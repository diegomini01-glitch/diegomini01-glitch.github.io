# Testing report

_Status (2026-11-30): all suites executed against the synthetic TEST bank and re-run against the validated bank — latest run
on the **final bank (993 approved questions, migrations 001–017)**: §2f and §2g. Independent exam-testing-agent simulations: §8
(run on the 986-question bank before round 2). Independent re-audit results: FINAL_QA_REPORT.md._

All results below were produced by actually running the tests in this repository's environment
(Postgres 16 locally with a Supabase auth stub; Chromium via Playwright). Nothing is reported as passed without execution.

## 1. Database integration tests — `supabase/tests/test_platform.py`
`python3 -m pytest project/aml/supabase/tests -q` → **33 passed** (2026-11-30, 15 consecutive runs with 0 failures after migration 014; earlier 30–32-test versions repeated ≈45 times).

Covered: grading (single/multi/true-false/matching/ordering, partial credit never scored), answer validation,
mastery formula, spaced-repetition ladder, first-exam composition and absence of answer keys in payloads, backend
chapter locking, unapproved/disabled questions never served, cross-user isolation, no direct table access for
`authenticated`/`anon`, internal functions not callable, server timer not reset by refresh, expiry only of the revealed
question while absent, grace window and late submissions, idempotent retries and `ALREADY_ANSWERED`, unrevealed/future
questions not answerable, pause rules, cross-device resume (second connection), restart recorded as abandoned with
exposures, pass → unlock and idempotent finish, exact 80 % passes / 73.3 % fails, current-chapter rule mandatory
(80 % total but 77.8 % chapter → fail), unlock never revoked and best score kept, timeouts count zero, finish requires all
questions, tampered grade → `needs_review` + engine error + no progress change, retry mix 8/3/16/3 for CH2,
practice modes (review / mistakes / free with filters; practice never unlocks), four concurrent tabs → exactly one
accepted submission, question versioning keeps history and versions are immutable, student report → admin queue →
confirmed error disables the question, final exam unlock after 9 modules with per-module coverage 4–12, 83.3 % fails /
85 % passes, exclusive (answer-leaking) pairs never share an exam (30 generations).

**Resolved:** the rare intermittent failure (≈1 in 8–25 runs) was `test_cannot_answer_unrevealed_or_future`, not the grace-window
test: when the randomly generated CH1 exam started with a *matching* question, the deliberately malformed answer was accepted
because a missing `pairs` field skipped the shape check (`jsonb_typeof(NULL) <> 'object'` is NULL). Found by the final QA audit;
fixed in migration 014 (applied live) with regression test `test_answer_with_missing_field_is_rejected`; 15/15 clean runs since.

## 2. Generation stress test — `supabase/tests/stress_generation.py`
≥1,000 exams per module + final over five synthetic learner profiles (fresh, strong, weak, retry, exhausted = 90 % of the
chapter already seen), isolated database. Report: `supabase/tests/stress_report.json`.

| Module | Exams | Invalid at 1st try | Dup. ids | Wrong length | Wrong split | Family repeats | Distinct q. used | Max deviation from targets (E/M/A/theory) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| CH1 | 1005 | 0 | 0 | 0 | 0 | 0 | 75/75 | 3/2/2/2 |
| CH2 | 1005 | 0 | 0 | 0 | 0 | 0 | 180 | 5/5/6/8 |
| CH3 | 1005 | 6 | 0 | 0 | 0 | 0 | 261 | 5/5/3/1 |
| CH4 | 1005 | 0 | 0 | 0 | 0 | 0 | 289 | 4/4/2/2 |
| CH5 | 1005 | 0 | 0 | 0 | 0 | 0 | 337 | 2/2/2/1 |
| CH6 | 1005 | 0 | 0 | 0 | 0 | 0 | 315 | 3/3/3/2 |
| CH7 | 1005 | 1 | 0 | 0 | 0 | 0 | 394 | 3/2/3/2 |
| CH8 | 1005 | 0 | 0 | 0 | 0 | 0 | 462 | 2/2/2/2 |
| COMP | 1005 | 0 | 0 | 0 | 0 | 0 | 442 | 3/2/3/0 |
| FINAL | 1004 | 0 | 0 | 0 | 0 | 0 | 698/1000 | 4/1/4/4; min per module = 4 |

(“Distinct q. used” includes previous-chapter questions, so it can exceed the chapter's own pool.)
7 of 10,049 first-try generations (0.07 %) failed validation; in production up to 5 seeds are tried, so the student
never receives an invalid exam. Large deviations (e.g. CH2 theory 8) occur only for the *exhausted* profile, where the
fallback chain deliberately prefers unseen questions over the ratio and records the documented fallback.
Previous-chapter material is spread: mean share of the most-used previous chapter 0.53 (CH3, two previous chapters) down to
0.21 (CH8, seven).

Findings fixed during stress testing: validator counted recently seen questions as supply (false errors); weak balance
weights (practical share missed with ample supply); topic-coverage clustering; and a quadratic step that made the
60-question final take 5.6 s — now ≈150 ms (Supabase's default statement timeout is 8 s).

### 2b. Stress run on the complete validated bank (2026-11-30, 986 approved questions)
Same generator and profiles, isolated copy of the full bank (`aml_full_stress`); 5 min 56 s in total.

| Module | Exams | Invalid at 1st try | Dup. ids | Wrong length | Wrong split | Family repeats | Pool | Distinct used | Max dev. E/M/A/theory |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| CH1 | 1005 | 0 | 0 | 0 | 0 | 0 | 73 | 73 | 2/3/1/3 |
| CH2 | 1005 | 0 | 0 | 0 | 0 | 0 | 150 | 223 | 1/1/1/1 |
| CH3 | 1005 | 0 | 0 | 0 | 0 | 0 | 125 | 288 | 3/3/2/2 |
| CH4 | 1005 | 0 | 0 | 0 | 0 | 0 | 123 | 346 | 2/2/2/3 |
| CH5 | 1005 | 0 | 0 | 0 | 0 | 0 | 73 | 364 | 1/1/1/1 |
| CH6 | 1005 | 0 | 0 | 0 | 0 | 0 | 94 | 422 | 1/1/1/2 |
| CH7 | 1005 | 0 | 0 | 0 | 0 | 0 | 124 | 510 | 2/2/2/2 |
| CH8 | 1005 | 0 | 0 | 0 | 0 | 0 | 150 | 626 | 1/2/2/4 |
| COMP | 1005 | 0 | 0 | 0 | 0 | 0 | 74 | 464 | 2/1/3/3 |
| FINAL | 1004 | 0 | 0 | 0 | 0 | 0 | 986 | 798 | 5/5/7/7; min per module = 4 |

**0 of 10,049** first-try generations failed validation (synthetic run: 7). Mean absolute deviation from the
difficulty/theory targets is ≤ 0.6 questions for every module; the final exam deviates more (mean 1.1–1.7, max 7 of 60),
because the real bank's difficulty/theory mix differs by chapter (e.g. CH1 is theory-heavy and easy, CH6/CH8 practice-heavy
and hard) and per-module coverage takes priority over the global mix. Fallbacks recorded are documented shortages
(`shortage_new`, mainly the *exhausted* profile; `shortage_failed` 95 in CH6).

### 2c. Other suites re-run on the complete bank (2026-11-30)
* `e2e/journey.cjs` — **JOURNEY OK**, 0 console errors.
* `e2e/greeting.cjs` — greeting boundaries 11:59→12:00, 19:59→20:00, 04:59→05:00 without reload, focus ring, centring 1440/1920/2560 — **OK**.
* `e2e/a11y.cjs` — **0 violation groups**.
* `pytest -rA` — **31 passed** (8.6 s) at that point; 33 after the fixes from §8 and the final audit.

### 2d. Release-candidate regression (2026-11-30, final bank after post-audit content revisions)
Bank: 986 approved; true/false keys rebalanced to 72 Verdadero / 75 Falso (audit I-2). Fresh database `aml_rc` from the
final import:
* stress run — **10,049 exams, 0 invalid at first try, 0 duplicate ids, 0 wrong length, 0 wrong split, 0 family repeats**;
* `pytest` — **33 passed**;
* `e2e/journey.cjs` — **JOURNEY OK**, 0 console errors; `e2e/a11y.cjs` — **0 violation groups**; `e2e/greeting.cjs` — **OK**.
Live project after import: 986 served questions, 72/147 true/false keys "Verdadero" (counted on the live database).

### 2e. Migrations 015–017 (opaque option ids, section mastery, result corrections) — local only, 2026-11-30
* `pytest project/aml/supabase/tests -q -rA`: **54 passed** (33 existing + 21 in `test_improvements.py`), 5 consecutive runs
  green (20–25 s each). New tests: grading with opaque ids for all five types; unknown/real/foreign tokens → `AML_BAD_ANSWER`;
  no real id in any student payload (reveal, state, draft echo, submit, retry, result, immediate feedback); tokens differ
  between attempts and are not derivable (hash candidates, uniform position over 400 maps); legacy rows (`id_map` NULL);
  section aggregates = independent SQL; correction: non-admin `AML_FORBIDDEN`, original preserved, history complete,
  idempotent (incl. 4 concurrent connections), unlock only when the rules allow (threshold, current-chapter rule),
  FINAL never unlocked without the nine modules, never lowered/revoked, mastery replay = stored state across exams,
  practice answers/timeouts and abandoned sessions, incremental fallback.
* Partial rollback `rollback/015_017_down.sql` + re-applying the listed migrations: function bodies, ACLs and columns
  identical to a database built from 001–014.
* Real bank (local copy, 1,005 questions): `journey.cjs` **JOURNEY OK**, 0 console errors (now also checks that every option
  id in the DOM is a random token, that browser storage only holds `aml-dev-config` / `aml-auth`, and drives a report →
  confirmed error → correction with mandatory reason → history → student note); `a11y.cjs` **0 violation groups** on 22
  pages (now including `#/admin` with the correction section and `#/resumen`, light and dark); `greeting.cjs` OK.

### 2f. Round-2 regression (2026-11-30, final bank: 993 approved, migrations 001–017)
Fresh database `aml_r2` built from the final import (development run; the independent re-audit repeats these itself):
* stress run — **10,049 exams; 1 invalid at first try** (CH6 *retry* profile: theory 2 vs target 6 — production retries up to
  5 seeds, so it is never served), 0 duplicate ids, 0 wrong length, 0 wrong split, 0 family repeats; final exam ≥ 4 questions
  per module in every exam; max deviation in the final 7/60 (difficulty A) — accepted by the owner; ≈150 ms per final exam;
* `pytest` — **54 passed** ×3 (33 previous + 21 in `test_improvements.py`: opaque ids, section mastery, result corrections);
* `journey.cjs` — **JOURNEY OK**, 0 console errors, browser storage holds only `aml-dev-config` and `aml-auth`;
  `a11y.cjs` — **0 violation groups** over 22 pages (light/dark, incl. admin correction screen and summary);
  `greeting.cjs` — **OK**.

### 2g. After the round-2 audit fixes (2026-11-30)
* `e2e/overflow.cjs` (new) — horizontal overflow **0 px** at 360 and 390 px on every student view, a result page and the admin
  page (before the fix: result 133–163 px, admin 41–894 px, results 250–280 px, summary 124 px);
* `journey.cjs` — **JOURNEY OK** on fresh accounts, twice consecutively on the same shared database (previously not re-runnable);
* `a11y.cjs` — **0 violation groups** (22 pages; scrollable tables are now keyboard-focusable regions);
* `greeting.cjs` — **OK** (centring at 1440/1920/2560 px unchanged).

### 2h. Bug OPQA-B1 — empty / small practice pools (2026-12-02, migration 019, local only)
* Root cause reproduced on a local DB after `rollback/019_down.sql`: a fresh student's `aml_start_practice('mistakes')` →
  `no_valid_exam` and one `engine_errors` row `generation_failed` (validation error `empty practice set`); with 019 re-applied →
  `AML_NO_MISTAKES` (hint in Spanish), 0 engine errors, nothing written.
* `pytest` — **63 passed** ×2 (56 previous + 7 in `test_practice_availability.py`: no mistakes (fresh and after a perfect exam,
  open sessions kept), one failed concept → shorter mistakes session, Práctica libre empty filters → `AML_NO_QUESTIONS` and
  restrictive filters → shorter session, Repaso inteligente on a locked chapter / single small topic, pool count equal to
  the generator's candidate table, RPC security); `tools/check_safeupdate.py` — 0 offenders.
* Real bank (local copy, 1,012 questions): `journey.cjs` **JOURNEY OK** (now checks the #/errores empty state on a fresh account
  and, after a failed exam, that the mistakes session starts); `a11y.cjs` **0 violation groups** over 24 pages (adds
  `#/errores`, light/dark); `overflow.cjs` **OK**; `greeting.cjs` **OK**.

### 2i. Operational audit fixes B-02…B-21 (2026-12-02, migration 020 + frontend, local only)
* `pytest` — **70 passed** ×3 (63 previous + 7 in `test_admin_validation.py`: thresholds 200/80, 0/0, null → `AML_BAD_THRESHOLD`
  with nothing changed; time factor 5, 0.5, 3.01, null → `AML_BAD_TIME_FACTOR`, 2.999 → 3.00; a question with a confirmed error
  cannot be reactivated (`AML_CONFIRMED_ERROR`) until a corrected version is imported, then it can and the new version is
  served; plain disable/reactivate unchanged; practice on locked chapters / impossible filters → `AML_NO_QUESTIONS`, 0 engine
  errors (B-03, 019); SECURITY DEFINER, search_path and `authenticated`-only grants; `020_down.sql` restores 008 and 020
  re-applies); `tools/check_safeupdate.py` — 77 functions, 0 offenders.
* Real bank (local copy, fresh DB): `journey.cjs` **JOURNEY OK** (adds PDF toggle label, overlay timer on the phone, all admin
  sections, no raw JSON in coverage); `a11y.cjs` **0 violation groups** over 26 pages (adds the open mobile menu, light/dark);
  `overflow.cjs` **OK**; `greeting.cjs` **OK**; new `opqa.cjs` **OPQA CHECKS OK** (B-02, B-04, B-05, B-06, B-07, B-08, B-09, B-10,
  B-13, B-14, B-15, B-16, B-18, B-19, B-20, B-21). The dev API now answers an unknown bearer token with 401 `PGRST301` like
  PostgREST, so the session-expiry path is exercised.

## 3. Browser end-to-end — `e2e/journey.cjs` (Playwright, Chromium)
**JOURNEY OK, 0 console errors.** Login → locked chapters explained → full Chapter I exam through the UI with a pause
between questions and resume from "Continuar donde lo dejaste" (pause button absent while a question is active) →
results with 15 corrections, filters partitioning correct/incorrect → correction link opens the PDF at the cited page →
PDF search highlights → Repaso inteligente with immediate feedback → history, syllabus, free practice, printable summary
→ iPhone 13 layout: dashboard and exam without horizontal overflow, PDF overlay during a timed question → admin page.
Earlier smoke run: timer 39 s → 36 s with the PDF open → 36 s after a full reload (not reset).

Bugs found and fixed by these runs: stray "null" text, PDF page counter, PDF pages shrinking in the viewer (could not
scroll to the linked page), feedback header showing the next question number, CSP directive ignored in `<meta>`.

## 4. Accessibility — `e2e/a11y.cjs` (axe-core 4.10.3, WCAG 2.0/2.1 A + AA)
Login, dashboard, exams, syllabus, review, practice, results, PDF viewer and an active exam question, in light and dark
mode: **0 violations** after darkening the light-mode warning and error colours (contrast 4.37 → ≥ 4.5).
Manual design choices: status always has text + icon (never colour only), visible focus rings, keyboard-operable
ordering (up/down buttons) and matching (selects), timer announcements via `aria-live` at 25 % and 5 s.

## 5. Performance (local, Postgres 16)
Start final exam 150 ms; chapter exam ≈100 ms; review session ≈100 ms; reveal 3 ms; dashboard 17 ms
(student with 600 answered questions).

## 6. Live Supabase project (`aml-learning-platform`)
| Test | How | Result |
|---|---|---|
| Owner administrator login with Google (OAuth, PKCE) | Performed by the owner on 2026-11-29 from `http://localhost:8000/blanqueo/` against the live project; screenshot supplied | **PASS** — dashboard loads (426 questions in bank), *Administración* menu visible, account e-mail shown |
| Google redirect | Playwright: production build → «Continuar con Google» | **PASS** — lands on accounts.google.com with redirect URI `…supabase.co/auth/v1/callback` |
| Student role restrictions | `supabase/checks/role_check.sql` on the live DB (throw-away users inside a transaction, rolled back; verified nothing persisted) | **PASS** — student: whoami=student, is_admin=false, dashboard OK, chapter I exam starts (15 q); admin overview → AML_FORBIDDEN; granting roles → AML_FORBIDDEN; locked chapter II → AML_LOCKED; direct read of answer tables → permission denied |
| Non-allowlisted Google account | same script | **PASS** — whoami allowed=false; every data call → AML_NOT_ALLOWED |
| Anonymous access | Data API with the publishable key, no session | **PASS** — `permission denied for function aml_dashboard`; schema `aml` not exposed |
| Privileges | catalogue queries on the live DB | **PASS** — 21/21 tables with RLS; 0 tables readable by anon/authenticated; 28 public functions, 0 executable by anon; 0 internal functions executable by clients |
| Student's own Google login | — | **UNVERIFIED** — to be done by the student (her account is allowlisted) |

## 8. Independent exam-testing-agent simulations (2026-11-30, complete bank, local copy)
Run by `exam-testing-agent` (one independent agent per exam) through the **student API only** (`devserver/student_cli.py`, the
same RPCs as the browser), TEST accounts `sim-<module>@test.local` with the earlier modules marked passed and the platform's
maximum time accommodation (×3, so that an agent can read the law within the timer; timer behaviour itself is tested in §1/§3
and in the functional run below). Agents had no access to the private bank or the database; every answer was logged
(`private/sim/<module>.log.jsonl`) **before** any correction was visible. Any disagreement went to `legal-qa-agent` for
adjudication — none was needed.

| Exam | Questions | Platform score | Agent's own score | Passed | Timeouts | Legal discrepancies |
|---|---:|---:|---:|---|---:|---:|
| CH1 | 15 | 100 % | 100 % | yes | 0 | 0 |
| CH2 | 30 | 100 % | 100 % | yes | 0 | 0 |
| CH3 | 25 | 100 % | 100 % | yes | 0 | 0 |
| CH4 | 25 | 100 % | 100 % | yes | 0 | 0 |
| CH5 | 15 | 100 % | 100 % | yes | 0 | 0 |
| CH6 | 20 | 100 % | 100 % | yes | 0 | 0 |
| CH7 | 25 | 100 % | 100 % | yes | 0 | 0 |
| CH8 | 30 | 96.7 % | 96.7 % | yes (current chapter 94.4 %) | 1* | 0 |
| COMP | 15 | 100 % | 100 % | yes | 0 | 0 |
| FINAL | 60 | 100 % | 100 % | yes (≥ 85 %) | 0 | 0 |

\* The CH8 agent was interrupted by a usage limit with a question revealed; on resume it had expired and scored zero, as designed.

**260 questions served, 259 answered blind (one expired, see \*); the platform's key agreed with the independent answer on all 259.** Exam composition
(current/previous split) and the pass rules were consistent in every result.

Platform defects found by these runs and fixed (migration 013, regression test `test_result_links_and_weakest_concepts`):
per-topic/article page links on the result screen pointed at the first page of any cross-reference instead of the rule's own
page; "Conceptos más débiles" listed concepts the student had just answered correctly (low-evidence mastery after one answer).
Content issues found in explanations/metadata (6 questions) were sent through revision + blind legal QA (see
QUESTION_BANK_QA_REPORT.md). Remaining observations are listed as limitations in FINAL_QA_REPORT.md (a few literal
true/false items that test little; some correct options recognisable by length/wording; some topic labels narrower than
the question).

### Functional run (`exam-testing-agent`, account with normal timers, student API only)
| Scenario | Result | Evidence |
|---|---|---|
| Locked chapter (start CH2 before passing CH1) | **PASS** | `AML_LOCKED`, also after a failed attempt |
| Refresh / resume / second device | **PASS** | same attempt, question and `deadline_at`; remaining time keeps decreasing |
| Pause only between questions | **PASS** | `AML_QUESTION_ACTIVE` while revealed; pause and resume between questions |
| Timeout (with and without a state read) | **PASS** | expired → `timed_out`, scored 0; late answer refused |
| Grace window | **PASS** | answer ≈1 s after deadline accepted |
| Two concurrent submissions (two sessions) | **PASS** | exactly one accepted, the other `AML_ALREADY_ANSWERED` |
| Unrevealed / future position | **PASS** | `AML_NOT_REVEALED` |
| Finish before all answered | **PASS** | `AML_NOT_COMPLETE` |
| Result before finish | **PASS** | `AML_NOT_FINISHED` |
| All-wrong exam | **PASS** | 0 %, failed, CH2 stays locked |
| Pass and advance | **PASS** | 15/15, CH2 unlocked, finish idempotent (`duplicate:true`) |
| Retry gets a new exam | **PASS (mix partly verified)** | new attempt; failed concepts re-asked with *different* questions; the exact 60/30/10 split is internal (verified in pytest `test_retry_mix_after_failure`) |
| Close browser, PDF during a timed question | covered by `e2e/journey.cjs` (§3) | — |

## 9. Not executed / unverified
* The student's own Google login — UNVERIFIED (her account is allowlisted; she must sign in once).
* The site served from GitHub Pages production (`www.diegomini.com/blanqueo/`) — UNVERIFIED until the PR is merged; all
  browser tests ran on the same files served locally, against the local API and (login) the live Supabase project.
* Google brand verification — owner action after the privacy/terms pages are live.
* Exam simulations ran on a local copy of the complete bank (identical content to the live project, verified by counts),
  not on the live project, so that test attempts never enter the production database.
