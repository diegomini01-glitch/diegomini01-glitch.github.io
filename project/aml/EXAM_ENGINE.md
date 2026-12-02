# Exam engine

Implementation: `supabase/migrations/004_selection.sql` (`aml._generate`, `aml._validate_generation`),
`005_attempts.sql` (attempt lifecycle, post-exam verification), `006_api.sql` (public RPCs).
Everything runs inside Postgres, deterministically; there is **no AI call at runtime**.

## 1. Eligible pool
A question is *servable* (`aml.servable_questions`) only if its current version is `APPROVED`, the question is
`active`, and its source document version is the active one. In addition, for a formal exam of chapter X:

* current-chapter questions: `chapter_id = X`
* previous-chapter questions: chapters the student has **passed** that come before X
* every question: `required_chapters ⊆ unlocked chapters` (never content from a locked chapter)

Final exam: all nine modules. Practice modes: chapters whose exam is unlocked, plus the filters chosen.

**Practice pools (`019_practice_availability.sql`, bug OPQA-B1).** «Repasar mis errores» keeps only questions of concepts the
student has failed at least once (`incorrect + timeouts > 0`). `aml._practice_pool` counts exactly the candidate pool of
`aml._generate` for practice modes (same predicate; equality is tested) and `aml_practice_availability(mode, filters)`
exposes the counts (`questions`, `max_session` = distinct families = largest possible session, `concepts`, `chapters`,
`failed_concepts`) so pages can show the state up front. `aml_start_practice` checks the pool first: an empty pool is a
normal situation, not an engine failure — it raises `AML_NO_MISTAKES` (mistakes) or `AML_NO_QUESTIONS` (review/practice
with filters that match nothing), writes nothing (no attempt, no `engine_errors` row, open sessions kept). A pool smaller
than the requested size gives a shorter session with everything available (validation accepts 1..N in practice modes);
the start response carries `requested` and `short` so the UI says so. `no_valid_exam` + `engine_errors` remain reserved
for genuine generation/validation failures.

## 2. Quotas and rounding
`n_prev = round(N × (1 − current_share))` (Postgres `round`: half away from zero), `n_current = N − n_prev`.
Difficulty and theory/practice targets follow the same rule: the first buckets are rounded, the last takes the remainder.

| Module | N | current | previous |
|---|---:|---:|---:|
| CH1 | 15 | 15 | 0 |
| CH2 | 30 | 27 | 3 |
| CH3 | 25 | 21 | 4 |
| CH4 | 25 | 20 | 5 |
| CH5 | 15 | 11 | 4 |
| CH6 | 20 | 14 | 6 |
| CH7 | 25 | 16 | 9 |
| CH8 | 30 | 18 | 12 |
| COMP | 15 | 9 | 6 |
| FINAL | 60 | ≥4 per module, ≤12 per module | — |

Difficulty / theory–practice targets are read from `aml.exam_configurations` (`difficulty_mix`, `theory_pct`).

## 3. Categories (mutually exclusive)
For current-chapter candidates, by the student's history of the question's **concept**:

| category | definition |
|---|---|
| `failed` | concept has incorrect/timed-out answers and no correct answer since the last failure |
| `reinforce` | concept evaluated before and not currently failed |
| `new` | concept never evaluated |

Previous-chapter candidates are `previous`; final-exam candidates `final`.

**First attempt** (no finished/abandoned exam of the chapter): all current questions come from `new`.
**Retry**: 30 % `failed`, 10 % `reinforce`, 60 % `new` (`retry_mix`).

## 4. Priority inside a category (documented fallback order)
| situation | priority |
|---|---:|
| unseen question (new formulation) | 100 |
| seen, but not within `recent_days` (7) | 40 |
| seen within `recent_days` (exact repetition) | −50 |

This implements the required fallback chain: unseen questions of the same concept → (same family) →
previously answered questions not seen recently → exact failed questions only as a last resort.
`new` questions add `5 × importance`. Previous-chapter questions use
`40·failed + 30·due-for-review + 0.3·(100 − mastery) + 5·importance + 15·related-to-current-chapter + 20·unseen − 40·seen-recently`.
Final exam: `30·failed + 20·due + 0.3·(100−mastery) + 5·importance + 25·unseen − 40·recent + 10·cross-chapter`.

## 5. Greedy, constraint-aware selection
Phases are filled in order (failed → reinforce → new → fallback_unseen → fallback_not_recent → fallback_any → previous;
final exam: 9 coverage phases of 4 + fill). At each step the candidate with the highest
`priority + band bonus (±35) + theory/practice bonus (±30) + new-topic bonus (70 until ⌈n_current/3⌉ topics are covered, then 15)
− 12 × (questions already taken from the same previous chapter) + jitter(0–39, from the seed)` is taken.

Hard constraints at every step: no duplicate question, no second question of the same **family**,
no pair listed in `exclusive_with` (answer leakage), final-exam per-module cap. If a fallback phase cannot fill
the exam without repeating a family, that is allowed and recorded as `family_repeat`.

Deficits are never silent: every phase records `wanted/got`, and `fallbacks` lists `shortage_*`,
`family_repeat`, `previous_replaced_by_current`. The whole `generation_meta` is stored with the attempt.

## 6. Runtime pre-exam validation (`aml._validate_generation`)
Checked before the attempt is created: exact length; unique ids; unique families (unless documented);
no exclusive pairs; every question servable (APPROVED, current version, active), with article, pages and excerpt,
valid timing (10–300 s) and a valid option/answer configuration; nothing from locked chapters; exact current/previous split;
topic coverage; final-exam module coverage; difficulty and theory/practice within tolerance
(`max(2, 15 % of N)`) — an error only if the eligible non-recent pool could have met the target and no pool shortage was recorded; otherwise a documented warning stored with the attempt.
Up to 5 seeds are tried; if none validates, nothing is served, the reason is stored in `aml.engine_errors`
and the student sees a clear message.

## 7. Determinism and snapshot
Seed = md5(user, chapter, mode, attempt number, try). The attempt stores question ids **and versions**, order,
shuffled option order, per-question time limit (already multiplied by the student's accommodation factor) and the
grading configuration. Refresh, logout, device change: the same snapshot is served. Restart = the old attempt is
recorded as abandoned (exposures and revealed-but-unanswered questions count) and a new seed is used.

### Opaque option identifiers (`015_opaque_option_ids.sql`)
Every attempt question also stores `id_map`: a random token per option / left / right / item (`'x' || 16 hex` from
`md5(gen_random_uuid())`, generated by an insert trigger; unique per question; different in every attempt; not derivable
from the attempt id, position, question id or real id). The browser only ever sees tokens: question payloads, drafts,
immediate feedback, results and corrections (`correct`, `option_explanations` keys, pairs, order, the answer echo) are
translated on the way out, and answers/drafts are translated back to the real ids before `_answer_valid` / `_grade`
(unknown tokens, or real ids, → `AML_BAD_ANSWER`). The database keeps real ids, so grading, `_option_order`, the
ordering "never shown already solved" rule, idempotent retries and post-exam regrading are unchanged. Rows created before
015 have `id_map = NULL` and use the identity mapping.

## 8. Timing
`deadline_at = revealed_at + time_limit` (server `now()`); the browser only displays it. A submission is accepted
until `deadline + 2 s` (network grace, `timing.grace_ms`); after that it is a timeout. A retried submission with the
same request id returns the stored outcome and never re-evaluates time. Only the revealed question can expire;
unseen questions have no deadline. Pausing is only allowed between questions.

## 9. Grading and post-exam verification (`aml._finalize`)
All-or-nothing per question (multi/matching/ordering require the exact full answer); equal weights; no negative marking.
Pass = `correct·100 ≥ pass_total_pct·N` **and** `current_correct·100 ≥ pass_chapter_pct·n_current` (integers, no rounding).
Before anything is stored the attempt is regraded from the frozen versions and checked (structure, positions, ids,
late answers, timeouts without answers, totals, unlock). Any inconsistency → status `needs_review`, an
`engine_errors` row, and **no** result/progress change. Mastery updates are applied in the same transaction and
verified (exposures added = N). Unlocks are never revoked; best score and first pass date are kept.
