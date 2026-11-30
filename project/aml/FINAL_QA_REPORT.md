# Final QA report (round 2 re-audit): "Celia sin Límites" AML study platform

_Independent re-audit by `final-qa-agent`, 2026-11-30, branch `claude/practical-shannon-c89k9d` at `4268c03` (draft PR, not merged,
nothing committed by this audit). Written from scratch. The round-1 report (`FINAL_QA_REPORT_round1.md`) was read for context
only. No status below is copied from it or from any developer report: every status rests on a command, query or review I ran
in this audit. This file contains no answer keys, no question texts with their answers, no personal e-mail addresses and no
secrets._

## 1. Verdict

**RELEASE.** There are no open Critical or High issues. Two **Medium** issues are open and should be fixed in the next cycle:

* **M-1:** at phone widths (360–430 px), four views are wider than the screen.
* **M-2:** residual test-wise cues remain in single-answer items.

Neither issue exposes an answer key, changes a score or unlocks a chapter. Four **Low** issues are also open (§3).

Counts over the 57 requirements in `REQUIREMENTS.md`: **PASS 53 · PARTIAL 4 · FAIL 0 · UNVERIFIED 0**.
The PARTIAL rows are R-BANK-5 (M-2), R-UI-1 (M-1, L-3), R-TEST-2 (L-1) and R-DONE-1 (L-2).
Owner-accepted limitations (§4) are recorded as notes, not as defects.

Of the 11 requirements that were PARTIAL in round 1, 9 are now PASS: R-INT-2, R-AGT-1, R-BANK-1, R-DIFF-1, R-MAST-1, R-REC-3,
R-SEC-1, R-ADM-2 and R-TEST-1. R-BANK-5 and R-DONE-1 remain PARTIAL, for new reasons (M-2, L-2).

## 2. What I ran (all in this audit)

| # | Command / action | Result |
|---|---|---|
| A1 | `python3 -m pytest project/aml/supabase/tests -q -rA`, **11 runs** (3 foreground, 7 background while the stress test ran, 1 with names listed) | **11 × 54 passed** (19–27 s), 0 failures. 33 tests in `test_platform.py` + 21 in `test_improvements.py` (5 parametrised opaque-id grading cases) |
| A2 | Stress test on my isolated copy: `createdb -T aml_r2 aml_qa3_stress`; `stress_generation.py --db aml_qa3_stress --per-chapter 1000 --out private/qa3/stress_report_qa3.json` | **10,049 exams, 0 invalid, 0 duplicate ids, 0 wrong length, 0 wrong split, 0 family repeats**. Final: ≥ 4 questions per module in all 1,004 exams; max deviation E/M/A/theory 6/6/8/9 of 60. Chapter exams: max deviation ≤ 4. Pool 992, because one CH1 question had been disabled in `aml_r2` by an e2e run before the audit (L-1) |
| A3 | `e2e/journey.cjs` with fresh accounts | Against the shared `aml_r2`: **FAIL 2/2** (test race, L-1). Against my clean copy `aml_qa3_journey` (prior test reports removed): **JOURNEY OK, errors: []**, 29 s. This includes the admin correction through the UI and the student's correction note |
| A4 | `e2e/a11y.cjs` (fresh account) | **0 violation groups**, 22 pages (light/dark, including `#/admin` and an active exam question) |
| A5 | `e2e/greeting.cjs` | **GREETING/FOCUS/CENTER OK** |
| A6 | Own API audit `scratchpad/qa/opaque_audit.py` (dev HTTP API, real bank): full CH1 exam + 10 practice sessions (2 per question type) | 177 student payloads and 678 option ids scanned: **0 real ids, 0 key fields before the result**. 75 answers sent with real ids → all `AML_BAD_ANSWER`. Grading with tokens correct for **all five types, right and wrong** (6 + 6 each). Draft echo in tokens 15/15. Result answers echoed in tokens. **0 problems** |
| A7 | `retry_tokens.py`: CH1 retry with overlapping questions; global token scan | Overlapping questions got different maps (2/2). 1,226 tokens: all distinct, all `x` + 16 hex |
| A8 | `_option_order` over every servable single/multi item × 200 seeds | Key rate per display position: single 25.0/25.0/25.1/24.9 %; multi 54.8/53.9/54.9/54.5 % → **no position cue** |
| A9 | Own Playwright audit `ui_audit.cjs` (keyboard only, network/DOM/storage scan, layouts, attacks) | Login by keyboard (5 Tabs to e-mail). "Empezar examen" reachable by Tab with a solid 2 px focus outline. 15 CH1 questions answered by keyboard. 57 RPC responses: 0 real-id patterns, 0 key fields before the result. DOM values and data-attributes: tokens only. Storage keys: `aml-dev-config`, `aml-auth`, one `aml-req-…` request id, no answer data. Pause button absent during a question **with the explanation text shown**, present between questions. Attacks: admin RPCs → `AML_FORBIDDEN`, `_correct_result` → 404, locked CH3 → `AML_LOCKED`. Layout: **overflow at 390 px** on two views (M-1) |
| A10 | `ovf*.cjs` overflow probes at 360/390/430/768 px | M-1 measured; 768 px is fine |
| A11 | `timer_pdf.cjs` (real clock) | Timer `00:39` in mm:ss with a bar, 0 `<audio>` elements. PDF open 4 s: 39 → 35 s, question still visible. Reload: 34 s (not reset). `warn` class at 10 s of 40 (= 25 %) with "Queda un cuarto del tiempo"; `crit` at 5 s with "Quedan 5 segundos". PDF: `#/pdf/20` → page 20; zoom 903 → 992 px; 12 chapter and 96 article entries; article choice navigates; full screen set |
| A12 | `correction_audit.py` + `gate.py` (017 scenarios through the public API as `authenticated`) | **17/18 checks passed as written**. The 18th (C1) was mis-specified by me: 12/15 overall with 77.8 % in the current chapter correctly stays failed. `gate.py` then corrected COMP to 15/15 and FINAL stayed locked as required. See R-ADM-2 |
| A13 | `sect.py` (016) | Dashboard section aggregates = my independent SQL (answered, correct, concepts total/evaluated); summary = dashboard; never-evaluated → `null` ("Sin evaluar"). Section labels/pages match PDF pp. 10, 15, 16 |
| A14 | `runqa.py` on my stress copy | `time_factor` 1.5 → 15/15 limits ×1.5; 1.0 → unchanged. Only 10 CH1 questions active → `no_valid_exam`, **one** `generation_failed` row with **5 tries**, no attempt created; friendly message mapped in `api.js:48` |
| A15 | Migrations on scratch DB `aml_qa3_mig`: 001–017 up → `rollback/015_017_down.sql` → 015–017 up → `rollback/001_down.sql` → 001–017 up | No errors. Fingerprint of every function body + ACL identical after each re-apply (`a38b514f…`). After full down: no `aml` schema, 0 `aml_*` functions |
| A16 | Live project, read-only `SELECT`s via the Management API (counts and hashes only) | §5 |
| A17 | Live project, anonymous `curl` with the publishable key | 8/8 RPCs → **401 permission denied**. Schema `aml` not exposed (PGRST106). Auth: e-mail provider **disabled**, Google enabled, anonymous users disabled, autoconfirm off |
| A18 | Bank checks (read-only, `scratchpad/qa/bankstats.py`, `r2set.py`, `r2auto.py`); `tools/validate_questions.py private/bank/questions.json --qa`; `tools/verify_map.py` | Validator: **1,012 questions, 0 errors**, 2 warnings (identical stem openings). Map: 73 articles, 0 missing, 0 excerpts not verbatim, 0 not on the cited page |
| A19 | Manual legal review of 36 revised + all 7 new questions against `source/` | §6 |
| A20 | Leak scan: all 280 blobs reachable from every ref (42 commits), commit metadata, tracked files | R-SEC-1 / R-INT-2 |
| A21 | Report figures recomputed from the data | §7 |
| A22 | Simulation logs `private/sim/*.log.jsonl` vs stored attempts in `aml_full` | 259 logged answers = stored answers, 259/259 graded correct; 1 timed-out question (260 served) |

## 3. Issues

None is Critical or High.

### M-1 (Medium): horizontal overflow at phone widths on four views
Measured as `document.documentElement.scrollWidth - innerWidth` for a student with one finished exam:

| View | 360 px | 390 px | 430 px | 768 px |
|---|---:|---:|---:|---:|
| `#/resultados` | 280 | 250 | 210 | 0 |
| `#/resumen` | 154 | 124 | 84 | 0 |
| `#/resultado/<id>` | – | 170 | – | – |
| `#/admin` | – | 894 | – | – |

Dashboard, exams, syllabus, practice, review, PDF and the exam question are 0 px. Cause: the `.scroll-x` wrappers and the
evolution chart (486 px) grow to their content width because their card/grid parents have no `min-width: 0`. On
`#/resumen`, the modules table is not wrapped in `.scroll-x` at all. The page then scrolls sideways and the fixed bottom
navigation stays 390 px wide (`scratchpad/qa/shots/390-resultados.png`, `390-resumen.png`). The iPhone part of `journey.cjs`
checks only the dashboard and the exam, so it misses this.
Reproduction: log in at a 390 × 844 viewport with an account that has a finished exam, open `#/resultados`, and evaluate
`document.documentElement.scrollWidth - innerWidth` (script `scratchpad/qa/ovf.cjs`).

### M-2 (Medium): residual test-wise cues in single-answer items
Position and id cues are gone (A6–A8), and true/false is balanced (72 V / 75 F). On the 543 approved single-answer items:
* the key is the **uniquely longest** option in **175 (32.2 %)**, against 25 % by chance. Round 1 was 49 %; none of the 175 is
  more than 25 % longer than the next option. 13 of the 104 length-revised items are still uniquely longest, by a few characters;
* absolute words ("solo", "únicamente", "exclusivamente", "nunca", "siempre", "en todo caso", "cualquier") appear in **35.0 %
  of distractors but only 11.4 % of keys**;
* the guessing strategy "drop options with absolute words, pick the longest of the rest" scores **43.9 %** (chance 25 %).
  "Pick the longest" alone scores 35.8 %.
This cannot get anyone to the 80 % pass mark without knowledge, but it weakens how well these items measure it.
Reproduction: `python3 -I scratchpad/qa/bankstats.py project/aml/private/bank/questions.json`, plus the heuristic snippet in
the audit log. Fix: in the next revision cycle, balance absolute wording between keys and distractors, and add a batch-level
warning for both cues to `validate_questions.py`.

### L-1 (Low): `e2e/journey.cjs` is not repeatable on a shared database
The script confirms the student's report, then waits for `.item:has-text("pendiente") button:has-text("Ver intentos afectados")`.
Any earlier confirmed report ("0 pendientes · 1 corregido") already matches that selector, so the script clicks a stale
candidate before the re-render. On `aml_r2` it failed 2 of 2 times: once with no "Corregir" button, and once after it corrected
another student's attempt, so "Resultado corregido" never appeared. It passes on a database with no earlier confirmed report.
Each run also confirms an error, which **disables a question** in the shared dev database. `aml_r2` now has 3 inactive CH1
questions: Q-CH1-0217 from a run before this audit, and Q-CH1-0001 and Q-CH1-0008 from my two runs. It also keeps 2 extra
corrections. The product logic is not affected.
Reproduction: run `STUDENT=<fresh>:<pw> node e2e/journey.cjs` twice against the same database.

### L-2 (Low): stale documentation
* `PROJECT_STATUS.md` still says "31 pytest" (actually 54), "986 approved" with the old per-module counts (CH6 94, CH7 124,
  COMP 74; actually 95/125/79), and "ROUND 2 … IN PROGRESS".
* `IMPLEMENTATION_PLAN.md:40` says "1,005 questions, 986 approved"; line 46 says "content-balance items in progress".
* `TESTING_REPORT.md` header (line 4) says "986 approved questions".
* No report states the round-2 length-cue result.

Every other figure I checked is correct (§7).

### L-3 (Low): the whole app is an `aria-live` region
`blanqueo/index.html:22` has `<div id="app" aria-live="polite">`, so screen readers may announce entire view re-renders. The
timer has its own `role="timer"` and an assertive `sr-only` region (`runner.js:110-125`). axe reports nothing, and I could not
test with a real screen reader. Suggested: drop `aria-live` from `#app` and announce view changes through a dedicated region.

### L-4 (Low): no family-level aggregate exposed — reclassified as not a defect
Recorded for completeness only. Family ids map 1:1 to concepts (993/993 approved items have `family_id = 'F-' + concept_id`),
so concept-level mastery is family-level tracking. **Closed, no action.**

### Observation (not an issue)
In stress runs, one question appears in 816–975 of 1,004 generated finals. The stress script rolls each exam back, so every
generation sees the same history. For one real student with changing history, three consecutive finals overlapped by
11–18 of 60 questions (A12 scratch run).

## 4. Owner-accepted limitations and unverifiable items
* **Bank size:** 993 approved, not exactly 1,000. Per module: CH1 73/75, CH4 123/125, CH5 73/75, CH6 95/100, COMP 79/75. Accepted.
* **Final-exam mix:** module coverage takes priority over the exact difficulty/theory distribution. My run: deviation up to
  9 of 60 (theory) and 8 (advanced); the developer run had up to 7; ≥ 4 questions per module in every final. Accepted.
* **The student's real Google login and the production domain** (`/blanqueo/` on GitHub Pages) can only be verified after
  deployment. Accepted. Live configuration is consistent with them (§5): Google enabled, e-mail provider disabled, the student
  allowlisted but not yet signed in.
* **Exam-testing-agent simulations** (R-SIM-1) ran before round 2. The 137 revised and 7 new items were not exam-simulated.
  They are covered by 100 % blind legal QA (A18) and my own review of 43 of them (§6).
* **Ordering type:** only 13 items.

## 5. Live project (read-only)
* **Migrations 001–017:** all 77 `aml.*` / `public.aml_*` functions have **identical `pg_get_functiondef` md5** to my local build
  of 001–017. Column fingerprint of the `aml` schema identical; triggers `exam_attempt_questions_id_map` and
  `exam_attempt_questions_closed` present.
* **Privileges:** 22/22 `aml` tables have RLS. 0 table grants to anon/authenticated/PUBLIC. 32 `public.aml_*` functions, 0
  executable by anon, all SECURITY DEFINER with a fixed `search_path`. 0 `aml.*` functions executable by anon or
  authenticated. No schema usage for either role. The only anon-executable function in `public` is Supabase's own
  `rls_auto_enable()` event-trigger helper, which cannot be called as an RPC.
* **Bank served:** 993 servable = the 993 approved ids in the private bank, same versions. Hashes of key and content equal to
  my local import for all 993. True/false: 72 Verdadero / 75 Falso, with the same per-module split as the bank.
  `_answer_valid(matching, {selected:…})` = false (014 live).
* **Accounts:** 1 auth user, allowlisted with the admin role. 2 allowlist entries (1 student, 1 admin); the student has not
  signed in yet, so the default applies. 1 `student_settings` row: `time_factor` 1.00, `is_test_user` false. 0 rows with a
  non-default factor or the test flag. 0 test-like addresses.
* **Test data:** 0 attempts, 0 results, 0 mastery/history rows, 0 reports, 0 corrections, 0 engine errors. 1 progress row
  (the admin's CH1 unlock: not passed, 0 attempts).

## 6. Legal content review (round 2)
The round-2 change set comes from the draft files written after 10:10 on 2026-11-30: **144 ids** (137 revised, 7 new), 152
draft versions, all designer output `PENDING`, all now `APPROVED` with a blind `legal-qa-agent` record.

* **Automated checks over all 144:** 0 key changes in the 104 single-answer revisions; 0 stem changes; the key text was
  reworded in 36. Uniquely-longest key: 104 → 13. 33 true/false items rephrased from literal statements into applied
  statements, 0 key flips. Excerpts verbatim (validator).
* **Manual review of 43 items** against `source/blanqueado_full.txt` and `source/pages/`:
  * 36 revised items, 4 per module (3 single + 1 true/false): Q-CH1-0205, -0118, -0217, -0021; Q-CH2-0010, -0412, -0019,
    -0413; Q-CH3-0325, -0006, -0025, -0001; Q-CH4-0015, -0123, -0322, -0003; Q-CH5-0019, -0018, -0117, -0021; Q-CH6-0324,
    -0014, -0101, -0009; Q-CH7-0405, -0410, -0304, -0012; Q-CH8-0215, -0117, -0423, -0121; Q-COMP-0113, -0118, -0023, -0009.
  * All 7 new items: Q-CH6-0601, Q-CH7-0601, Q-COMP-0601…0605.
  * **Result: 43/43 keys legally exact; no distractor arguably correct; no answer leak in stems or scenarios.**
  * Points checked against the text included:
    * the art. 52.4 a)/b) "cuando no deba calificarse como muy grave" proviso, and the absence of an art. 51.2.c;
    * the art. 61.4 caducidad consequence ("nuevo acuerdo de incoación en tanto no haya prescrito");
    * the minimum fine for graves (art. 57.1.a, 60,000 €);
    * art. 34.3.b bearer instruments;
    * art. 43.4 (designated prosecutor; control after access only);
    * DF1 (Ley 12/2003 arts. 4, 6 and 9);
    * the pending-amendment items, whose stems state the wording and date (48 bis.6 "vigente hasta el 24 de enero de 2027";
      46 bis.5 "que entra en vigor el 25 de enero de 2027").
  * Residual length difference: in 5 of the 43 the key is still longest by 2–13 characters (part of M-2).
* **True/false key balance:** 72 V / 75 F overall, balanced in every module (CH1 5/5 … COMP 6/6).
* **Coverage decisions** (`COVERAGE_DECISIONS.json`): 11 excluded concepts, namely
  * C01-A01-15: citation of a definition held in an EU regulation;
  * C07-A45-22: State liability with obsolete references;
  * C09-DA1-11: enabling clause;
  * C09-DT4-01 and C09-DT6-01: spent transitional rules;
  * C09-DF1-01 and C09-DF2-01: renaming of other laws;
  * C09-DF2-02: sanctions under Ley 19/2003;
  * C09-DF3-01: amendment of Ley 35/2003;
  * C09-DF4-01: constitutional basis;
  * C09-DF7-03: signature date.

  All 11 exclusions are reasonable: none sets an obligation for obligated entities under Ley 10/2010. The 11 excluded are
  exactly the 11 uncovered concepts. The 5 concepts marked "covered by new questions (round 2)" are covered.

## 7. Report figures checked against the data
| Report | Result |
|---|---|
| QUESTION_BANK_COVERAGE.md | All match. 993 approved; every per-module column (approved, concepts covered, articles, L1–2/L3/L4–5, theory/practice, cross-chapter); types 543/171/147/119/13; levels 27/233/416/278/39; 780 concepts / 769 covered; the 11-item uncovered list |
| QUESTION_BANK_QA_REPORT.md | All match. 1,012 ids; 993/15/4; first verdicts 858/149/5; 1,402 records; 1,392 blind answers, 0 disagreements; severities 559/178/143/3/3; per-module table. Recomputed separately: the blind answer equals the key for 993/993 approved current versions |
| TESTING_REPORT.md | §2b and §2f match the stress artefacts (`stress_report_real.json`, `stress_report_r2.json`: 1 invalid in CH6, final max 7). §8 259/260 matches the logs and DB (A22). Stale header (L-2) |
| PROJECT_STATUS.md, IMPLEMENTATION_PLAN.md | Stale figures (L-2) |
| COVERAGE_DECISIONS.json | Consistent with the bank (§6) |

## 8. Traceability matrix

| ID | Requirement (short) | Implementation | Evidence (this audit) | Status | Notes |
|---|---|---|---|---|---|
| R-INT-1 | Under `/blanqueo/`, other pages unchanged | `blanqueo/` | `git diff --name-status origin/main...HEAD`: outside `project/aml`, `blanqueo`, `.claude` only `.gitignore` (added) | PASS | Production URL: accepted post-deployment item (§4) |
| R-INT-2 | Account sign-in; no exposure of credentials/keys/data; no destructive DB changes | `js/app.js` (Google PKCE), `010_allowlist.sql` (`_me`) | A17: e-mail provider disabled, Google enabled. §5: 1 allowlisted user, roles correct. A20: only the publishable key; no `sb_secret`/JWT/PAT/private keys. `service_role` appears only in the test stub and audit text. Addresses: only `@test.local` / `@example.invalid` / `@stress.local`, the published contact and generic placeholders (`admin@`, `student@`, `someone@`, `correo@` at gmail). The owner's own identity appears only in 4 pre-existing `main` commits (2026-05-22). Migrations only create/replace (A15) | PASS | Student's own Google login: owner-accepted post-deployment item |
| R-INT-3 | Reuse infrastructure; no unneeded services | GitHub Pages + Supabase; `IMPLEMENTATION_PLAN.md` | CSP `connect-src` self + `*.supabase.co` (+ local dev). The only external origin in `index.html`/JS is the project URL | PASS | |
| R-AGT-1 | Six agents with roles/inputs/outputs/acceptance | `.claude/agents/*.md` | All 6 files have Responsibilities, Inputs, Outputs, Acceptance criteria and Boundaries sections (read) | PASS | |
| R-AGT-2 | No self-certification; blind QA 100 %; re-review | `tools/blind.py`, `bank/qa/*` | All 152 round-2 draft versions `PENDING`. 993/993 approved current versions have an APPROVED `legal-qa-agent` record whose blind answer equals the key. 1,392 blind answers, 0 disagreements | PASS | |
| R-DOC-1 | Persistent docs | `project/aml/*.md` | All present; this file rewritten | PASS | Accuracy under R-DONE-1 |
| R-LEG-1 | Complete legal map | `LEGAL_KNOWLEDGE_MAP.json`, `map/` | A18 `verify_map.py`: 780 concepts, 73 articles, 0 missing, 0 not verbatim, 0 off-page | PASS | |
| R-LEG-2 | Structure vs PDF; version/date displayed | `002_reference_data.sql`, `views/pdfpage.js:10` | PDF SHA-256 `6036b259…07d1` = `source/SHA256` = local DB = live DB. UI text "actualizado a 25 de noviembre de 2026" | PASS | |
| R-LEG-3 | Every question supported by the PDF; pending amendments | `validate_questions.py` | A18 0 errors. §6: 43/43 legally exact; pending-amendment items state the wording and date | PASS | |
| R-BANK-1 | ≈1,000 validated with target distribution | private bank | 993 approved; per-module counts as in §4 | PASS | Priority S; owner-accepted size |
| R-BANK-2 | Coverage of relevant concepts; no inflation | same | 769/780 covered; 11 exclusions reviewed and reasonable (§6); 754 families, max 4 per family | PASS | |
| R-BANK-3 | Full data model | `001_schema.sql`, `QUESTION_SCHEMA.md` | Validator 0 errors on all 1,012 (required fields, pages, excerpt, timing, QA status) | PASS | |
| R-BANK-4 | Types incl. practical and cross-chapter | — | single 543, multi 171, true/false 147, matching 119, ordering 13; practice 545; cross-chapter 170 | PASS | Ordering thin (13) |
| R-BANK-5 | Distractor quality; no position/length cues | `_option_order`, 015 tokens, content revisions | Position: none (A8). Ids: opaque (A6, A7). True/false 72/75. §6 distractors plausible and wrong in 43/43. **Length/absolute-word cues remain (M-2)** | PARTIAL | M-2 (Medium) |
| R-GEN-1 | Deterministic, no runtime AI | `004/012 _generate` | `git grep` for AI/HTTP extensions (openai, anthropic API, pg_net, http_request, …) in `blanqueo/` and migrations: 0 hits. A2 | PASS | |
| R-GEN-2 | Snapshot at start; never regenerated | `005 _create_attempt`, 015 trigger (id_map at insert) | pytest `test_timer_server_side_refresh_does_not_reset`, `test_pause_rules_and_cross_device_resume`; A11 reload same question | PASS | |
| R-REP-1 | New/failed/reinforce/mastered; retry 60/30/10 | `_generate`, `EXAM_ENGINE.md` | pytest `test_first_exam_ch1_composition_and_no_leaks`, `test_retry_mix_after_failure`; A2 category mixes | PASS | |
| R-REP-2 | No duplicates/family repeats; unlimited attempts; never easier | same | A2: 0 duplicates, 0 family repeats in 10,049 exams; difficulty targets are fixed per stage (independent of results); pytest restart test | PASS | |
| R-CUM-1 | Current/previous proportions, spread | `exam_configurations` | A2: 0 wrong splits; most-used previous chapter share 0.54 (CH3) → 0.20 (CH8) | PASS | |
| R-DIFF-1 | Five levels; stage targets with fallback | `difficulty_mix`, `theory_pct` | Levels 1–5 present; A2 chapter exams max deviation ≤ 4, final ≤ 9 with documented module-coverage priority | PASS | Priority S; owner-accepted final mix |
| R-PASS-1 | Sequential unlock; ≥80 % total and chapter; integer rule | `_unlocked`, `_finalize` | pytest `test_locked_chapter_rejected_by_backend`, `test_exact_threshold_passes_and_just_below_fails`, `test_current_chapter_rule_is_mandatory`; A9 `AML_LOCKED`; A12 C1 (77.8 % chapter → still failed) | PASS | |
| R-PASS-2 | Equal weights, no negatives, all-or-nothing | `_grade` | pytest `test_grading_single_multi_tf`, `test_grading_matching_ordering`, `test_timeouts_count_as_zero`; A6 | PASS | |
| R-PASS-3 | Permanent unlock, best score, backend, configurable | `student_progress`, `aml_admin_set_chapter_thresholds` | pytest `test_unlock_never_revoked_and_best_score_kept`, `test_full_pass_unlocks_next_and_is_idempotent`, `test_correction_never_lowers_or_revokes` | PASS | |
| R-MAST-1 | Tracking at chapter/section/article/topic/concept/family/question/difficulty/type | `007`, `016 _section_stats`, `student_question_history` | A13 section aggregates = independent SQL; dashboard and summary show sections. Family = concept 1:1 (993/993) | PASS | Round-1 gap closed |
| R-MAST-2 | Transparent deterministic formula; never-evaluated ≠ low | `_mastery_value`, `MASTERY_MODEL.md` | pytest `test_mastery_formula`, `test_mastery_replay_reproduces_stored_state`; A13 null → "Sin evaluar" | PASS | |
| R-SR-1 | Spaced repetition drives exams/review/dashboard | `_record_answer` | pytest `test_spaced_repetition_intervals`, `test_practice_modes`; journey "Repaso" with feedback | PASS | |
| R-TIME-1 | Default timer table; justified adjustments | `QUESTION_SCHEMA.md`, validator | Validator enforces ±30 s and `time_note`: 0 errors, no time warnings | PASS | |
| R-TIME-2 | mm:ss, bar, 25 % warning, last seconds, no sound | `runner.js:110-125` | A11 | PASS | |
| R-TIME-3 | Server-authoritative; PDF/hidden/refresh; clock-independent | `_expire`, deadline at reveal | A11 (PDF, reload); pytest `test_expiry_while_absent_only_affects_revealed_question`, `test_late_submission_and_idempotency` | PASS | |
| R-TIME-4 | Configurable accommodations | `student_settings.time_factor` | A14: ×1.5 applied to 15/15 limits | PASS | |
| R-REC-1 | Server persistence; states; immediate save; drafts never scored | `005`, `015 aml_save_draft` | pytest pause/restart tests; A6 draft echo 15/15 in tokens | PASS | |
| R-REC-2 | Restore exactly after refresh/device change | `_state`, `aml_get_attempt` | pytest cross-device test; A11 reload | PASS | |
| R-REC-3 | Pause only between questions, with explanation | `006` `AML_QUESTION_ACTIVE`, `runner.js:163` | A9: no pause button and explanation text shown during a question; button present between questions; pytest `test_pause_rules_and_cross_device_resume` | PASS | Round-1 gap closed |
| R-REC-4 | Concurrency; idempotent submit/finish | `_lock_attempt`, request ids | pytest `test_concurrent_submissions_two_tabs`, `test_late_submission_and_idempotency`, `test_correction_by_confirmed_report_and_concurrency` | PASS | |
| R-UX-1 | Focused exam UI; one question; no early correctness | `views/runner.js` | A9 screenshots `1280-question.png`, `390-question.png`; 0 key fields before the result | PASS | |
| R-UX-2 | Intentional confirm; no double submit; continue; restart warned | `runner.js`, `chapters.js` | Confirm disabled until answered (screenshot); journey pause → "Continuar examen"; pytest restart/abandon | PASS | |
| R-PDF-1 | Viewer features | `js/pdfviewer.js` | A11 + journey (search highlight, mobile overlay) | PASS | |
| R-PDF-2 | PDF during exam; timer continues; links; file unchanged | `runner.js togglePdf` | A11; journey correction link opens the cited page; SHA-256 unchanged | PASS | |
| R-RES-1 | Result metrics, comparison, best | `views/result.js`, 017 result | Journey result page; A12 correction note and original shown to the student | PASS | Phone-width overflow under R-UI-1 |
| R-RES-2 | Per-question review and filters | `views/result.js` | Journey: 15 reviews, filters partition | PASS | |
| R-RES-3 | Deterministic recommendations | `_recommendations` | pytest `test_result_links_and_weakest_concepts` | PASS | |
| R-DASH-1 | Dashboard | `views/dashboard.js` | Journey ("Capítulo II por secciones"); A9 390 px dashboard 0 overflow | PASS | |
| R-PRAC-1 | Review/mistakes/free practice; never unlocks | `aml_start_practice` | pytest `test_practice_modes`; A6: 10 practice sessions with immediate feedback | PASS | |
| R-FIN-1 | Final exam rules | `_unlocked`, FINAL config, `views/summary.js` | pytest `test_final_exam_unlock_and_coverage`; A2 ≥ 4 per module in 1,004 finals; A12 FINAL gate | PASS | Owner-accepted mix |
| R-UI-1 | Accessible, responsive, keyboard, screen reader | `assets/app.css`, views | A4 0 axe violations (incl. contrast); A9 keyboard-only exam, focus ring; **M-1 overflow at phone widths**; L-3 | PARTIAL | M-1 (Medium), L-3 (Low) |
| R-DB-1 | Entities, constraints, history, reversible migrations | `001`–`017`, `rollback/` | A15; pytest `test_question_versioning_preserves_history` | PASS | |
| R-SEC-1 | Isolation; server-side keys/score/timer; no answers in bundles/storage/early payloads; admin protected | `015`, `009`, `010`, `017` | A6–A9 (opaque ids, payload/DOM/storage scans, attacks); A16/A17 live privileges and anon denial; A20 none of 1,069 stems and no explanation opening in any public blob; the 47 key-option strings found are the law's own wording (42 verbatim BOE text, 5 map rule summaries) with no question link; pytest `test_other_user_cannot_access_attempt`, `test_no_direct_table_access_and_anon_denied`, `test_no_real_id_in_any_student_payload_exam` | PASS | Round-1 I-3 closed |
| R-RUNQA-1 | Pre-exam validation, bounded retries, logged, friendly | `_validate_generation`, `api.js:48` | A14 | PASS | |
| R-POSTQA-1 | Atomic idempotent post-exam verification | `_finalize`, 017 consistency check | pytest `test_post_exam_verification_blocks_tampered_grade`; idempotent finish test | PASS | |
| R-ADM-1 | Admin features | `views/admin.js`, `008`, `017` | A4 admin page 0 violations; journey admin page; candidates/affected/history RPCs exercised (A12) | PASS | Admin layout at 390 px under M-1 |
| R-ADM-2 | Reports → queue; no automatic change; audited correction | `017 _correct_result`, admin UI | Journey (clean DB): report → confirm → correct with mandatory reason → history → student note. A12: student `AML_FORBIDDEN`; reason < 10 → `AML_BAD_REQUEST`; 11 → 12/15 passes, unlocks CH2 only; audit row (reason, actor, timestamp, before/after, original question, progress before/after, mastery method `replay`, unlocks); `exam_results.original` and per-question `original_outcome` kept, state/answer untouched; mastery correct +1, not lower; repeat → `duplicate`, 1 row; already correct → `unchanged`; legacy RPC follows the same path; student sees the note, not internal snapshots; FINAL unlocked only when all 9 modules passed, and stays locked when CH8 is not passed even after COMP is corrected to 15/15; correction below threshold → no unlock. pytest 10 correction tests | PASS | Round-1 I-5 closed |
| R-TEST-1 | Unit + integration tests executed | `supabase/tests` | A1: 11 × 54 passed, 0 failures | PASS | Round-1 flakiness closed |
| R-TEST-2 | E2E journeys incl. mobile/desktop, attacks | `e2e/*.cjs` | A3–A5, A9 | PARTIAL | L-1: `journey.cjs` not repeatable on a shared DB; the iPhone check misses the views in M-1 |
| R-TEST-3 | ≥ 1,000 exams per module, isolated | `stress_generation.py` | A2 (all 10 modules re-run) | PASS | |
| R-SIM-1 | Independent exam agent without the key; adjudication | `exam-testing-agent.md`, `student_cli.py` | A22 | PASS | Run before round 2 (§4) |
| R-DONE-1 | Definition of done; limitations documented; no placeholders | docs | §7 | PARTIAL | L-2 |
| R-COST-1 | No paid AI or recurring cost | — | A16/A20 no AI calls; free Supabase + Pages | PASS | |

## 9. Verification of the round-1 corrections and round-2 improvements
| Item | Verdict | Evidence |
|---|---|---|
| 014 missing-field answers rejected | Verified | Local: matching `{selected}` / `{}` → false, ordering `{pairs}` → false, single `{order}` → false, multi duplicates → false; `_answer_map` rejects missing fields; live matching `{selected}` → false; pytest `test_answer_with_missing_field_is_rejected`; 11 clean suite runs |
| True/false key balance | Verified | Bank and live 72/75, every module balanced |
| Pause explanation during an active question | Verified | A9, `runner.js:163` |
| Documentation figures | Mostly verified | §7; L-2 |
| 015 opaque option ids | Verified | A6–A9; live functions identical |
| 016 mastery by section | Verified | A13 |
| 017 audited correction + admin UI | Verified | A3 (clean DB), A12 |
| Agent definitions | Verified | R-AGT-1 |

## 10. Test data left by this audit (local only; nothing written to the live project)
* `aml_r2`: accounts `qa3-j1`, `qa3-j2` (attempts, 2 confirmed reports, 1 correction). Q-CH1-0001 and Q-CH1-0008 are now
  inactive (L-1). The dev API was restarted on `aml_r2` with the original accounts (admin, `celia`, `r2a`, `r2b`) plus
  `qa3-j1`/`qa3-j2`, and is running on 127.0.0.1:54321.
* Scratch databases: `aml_qa3_stress` (stress copy, also used for A14; 10 CH1 questions left active),
  `aml_qa3_journey` (clean journey copy, A3/A6/A9/A11–A13), `aml_qa3_mig` (A15).
* Stress report: `project/aml/private/qa3/stress_report_qa3.json` (git-ignored).
* Scripts and screenshots: `/tmp/claude-0/-home-user/18f7b0b4-d195-5e5b-ad1d-8a8b991fc2ee/scratchpad/qa/`.

## Resolution log (orchestrator, after this audit — not part of the independent verdict)
| Issue | Action | Evidence (run after the fix) |
|---|---|---|
| M-1 (Medium) phone-width overflow | **Fixed** — `app.css`: flex/grid children may shrink, charts scale, filter selects shrink, list items wrap on narrow screens; unwrapped tables in summary/admin placed in scroll containers | new `e2e/overflow.cjs`: 0 px overflow at 360 and 390 px on every student view, a result page and admin; greeting/centring at 1440/1920/2560 px unchanged |
| M-2 (Medium) absolute-wording cue | **Open — owner decision.** Heuristic "skip options with absolute wording, pick the longest" scores 45 % (242/543) vs 25 % chance; 156 items have the correct option as the only one without absolute wording among ≥ 2 absolute distractors. Many of those distractors are legally meaningful (they test that the law has exceptions), but together they form a test-wise cue. Reducing it needs another designer + blind legal QA round (≈ 150 items) | QUESTION_BANK_QA_REPORT.md §Answer-pattern checks |
| L-1 journey not re-runnable | **Fixed** — the report carries a per-run tag; the admin step selects that report and the student's own attempt row | two consecutive JOURNEY OK on the same shared database |
| L-2 stale figures | **Fixed** — PROJECT_STATUS, IMPLEMENTATION_PLAN, TESTING_REPORT header; answer-pattern statistics now generated into QUESTION_BANK_QA_REPORT.md | — |
| L-3 app-wide `aria-live` | **Fixed** — removed; after each navigation the page title is set and announced once through a small polite live region; focus still moves to `<main>` | a11y.cjs 0 violation groups (22 pages); not tested with a physical screen reader |
| (found while fixing M-1) scrollable tables not keyboard-focusable | **Fixed** — every `.scroll-x` region gets `tabindex=0`, `role=region` and a label | axe `scrollable-region-focusable` resolved |
