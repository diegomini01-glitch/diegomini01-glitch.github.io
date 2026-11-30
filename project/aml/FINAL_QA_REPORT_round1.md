# Final QA report: "Celia sin Límites" AML study platform

_Audit by `final-qa-agent`, 2026-11-30, branch `claude/practical-shannon-c89k9d` at commit `c7e6fdc` (draft PR #2, not merged).
Every PASS below is backed by a command I ran during this audit or by an artefact I re-checked myself. Earlier results that I
only read and did not re-run are labelled "recorded".
No answer keys, question texts with their answers, personal e-mail addresses or secrets appear in this file._

## 1. Verdict

**RELEASE (conditional).** There are no open Critical or High issues. The owner can merge the PR. Follow-ups:

* Four **Medium** issues are open. Three are about question-bank quality (cues in the answer keys) and one is a gap in
  answer validation that makes one test intermittent. None of them lets a student see the answer key, change a score or
  unlock a chapter. They do weaken how well some items measure knowledge. Fix them in the next revision cycle (§3).
* Some things cannot be verified from this environment, so they stay **UNVERIFIED**: the student's own Google login, the
  GitHub Pages production URL after the merge, and live-project behaviour beyond the anonymous checks (§4). They become
  verifiable only after the owner merges the PR.

Counts over the 57 requirements in `REQUIREMENTS.md`: **PASS 46 · PARTIAL 11 · FAIL 0 · UNVERIFIED 0**.
Some PARTIAL rows have a part that is unverified; it is named in the row.

### What I ran in this audit
| # | Command / action | Result |
|---|---|---|
| A1 | `python3 -m pytest project/aml/supabase/tests -q -rA` | **32 passed in 5.75 s** (names in §2 evidence column) |
| A2 | The same suite 15 more times (3 + 12 runs, some while the stress test was running) | 14 × 32 passed, **2 × 1 failed**. The captured failure is `test_cannot_answer_unrevealed_or_future`: "DID NOT RAISE". Root cause found, see issue I-1 |
| A3 | Restarted `devserver/dev_supabase.py` on DB `aml_full` (complete bank) with the original arguments plus fresh test accounts `qa-*@test.local` | running on 127.0.0.1:54321 |
| A4 | `STUDENT=qa-j1@test.local:… node e2e/journey.cjs` | **JOURNEY OK**, `errors: []`, 18 s |
| A5 | `STUDENT=qa-a1@test.local:… node e2e/a11y.cjs` | **violation groups: 0** (light and dark, 9 views each) |
| A6 | `node e2e/greeting.cjs` | **GREETING/FOCUS/CENTER OK** |
| A7 | Own Playwright audit (`scratchpad/qa/audit.cjs`): keyboard-only login and full CH1 exam (15 questions), scan of every API response, storage scan, attack calls, layouts at 390 px and 1280 px | see R-UI-1, R-SEC-1, R-TEST-2 |
| A8 | Own Playwright timer test with a fake clock (`timer.cjs`) | 25 % warning, last-5 s state, reload with local clock +2 h, PDF open: all as required |
| A9 | Own axe run on the result page, summary, syllabus (1280 and 390 px) and admin page, light and dark | **0 violation groups** |
| A10 | Own PDF viewer check (`pdf.cjs`): direct page link, zoom, chapter and article navigation, full screen | all working |
| A11 | `stress_generation.py --db aml_full_stress --chapters CH2,CH8,FINAL --per-chapter 1000` | 3,014 exams, **0 invalid, 0 duplicates, 0 wrong length or split, 0 family repeats**. FINAL: min 4 per module, max deviation E/M/A/theory 4/3/4/6 |
| A12 | Scratch pytest files, run on a separate DB `aml_qa_audit`: admin credit correction, retry difficulty, generation-failure path | 3 passed |
| A13 | Migrations up → `rollback/001_down.sql` → up again, on a scratch DB | no errors. 28 public functions; after rollback 0 functions and no `aml` schema; reapplied cleanly |
| A14 | Catalogue privilege queries on `aml_full` | 21/21 tables with RLS. 0 grants to anon/authenticated. 0 public functions executable by anon. 0 internal functions executable by authenticated. All public functions SECURITY DEFINER with a fixed search_path |
| A15 | Live project, anonymous only (`curl` with the publishable key) | `aml_dashboard`, `aml_catalog`, `aml_whoami`, `aml_admin_export_qa`, `aml_start_exam` → **HTTP 401, permission denied**. Schema `aml` not exposed (PGRST106). Auth settings: email/password provider **disabled**, Google enabled, anonymous users disabled, autoconfirm off |
| A16 | Leak scan of the public repo: `git ls-files`, every tracked file, the full branch history and commit metadata | see R-SEC-1 / R-INT-2 |
| A17 | Bank audit scripts over `project/aml/private/` (read-only; only aggregates are reported here) | see the R-BANK and R-LEG rows |
| A18 | Cross-check of the exam-testing-agent logs (`private/sim/*.log.jsonl`) against the attempts stored in `aml_full` | 259 logged answers = 259 stored answers, 259/259 graded correct |

## 2. Traceability matrix

| ID | Requirement (short) | Implementation | Evidence (this audit unless marked "recorded") | Status | Notes |
|---|---|---|---|---|---|
| R-INT-1 | Lives under `/blanqueo/`, other pages unchanged | `blanqueo/` | `git diff --name-status origin/main...HEAD`: every change outside `project/aml`, `blanqueo`, `.claude` is limited to `.gitignore` (added). `index.html`, the `CNAME` file and the two existing pages are untouched | PASS | Production URL itself is unverified until the merge (§4) |
| R-INT-2 | Account sign-in; no exposure of credentials, keys or data; no destructive DB changes | `blanqueo/js/app.js:93-131` (Google OAuth PKCE; password form only on localhost), `010_allowlist.sql:14-22` (`_me` requires a verified, allowlisted e-mail) | A15: live email provider disabled, so nobody can register someone else's address with a password. A16: only addresses in tracked files are the published contact, `@test.local`/`@example.invalid` test accounts and generic `student@`/`admin@`/`someone@`/`correo@gmail.com` placeholders. Real student/admin addresses do not appear in the files, the history or the commit metadata (all commits `noreply@anthropic.com`). Only key: the publishable key in `config.js`. No `service_role`/`sb_secret`/JWT/PAT strings. Migrations only create; rollback is a separate script | PARTIAL | The student's own Google login is **UNVERIFIED**. The owner's admin login is recorded (TESTING_REPORT §6, 2026-11-29), not re-run |
| R-INT-3 | Reuse infrastructure, no unneeded services, decisions documented | GitHub Pages + one free Supabase project; `IMPLEMENTATION_PLAN.md` | Vendored `supabase-2.119.0`, `pdfjs-6.4.299` (with licences). CSP `connect-src` allows only self + `*.supabase.co` (+ localhost dev). No other third-party origins in `index.html` or JS | PASS | |
| R-AGT-1 | Six reusable agents with role/inputs/outputs/acceptance criteria | `.claude/agents/*.md` (6 files) | Files read. All six exist with name, description, tools and instructions | PARTIAL | I-10 (Low): explicit inputs/outputs/acceptance sections only in `legal-research-agent`; the others are terse |
| R-AGT-2 | No self-certification; QA 100 % and blind; re-review after revision | `tools/blind.py`, `validate_questions.py` (designer output must be PENDING), private `bank/qa/*.rN.answers.json` | A17: 1,005 question ids, 1,194 QA records (1,184 with an independent answer saved before comparison, 10 consolidation decisions). Every approved current version has an APPROVED record. Recomputed the blind answer against the current key for 1,005 records: **0 mismatches**. Every reviewer is `legal-qa-agent` | PASS | Process independence is shown by the artefacts; the agent runs themselves cannot be re-executed |
| R-DOC-1 | Persistent progress/plan/coverage/QA/testing/final-QA docs | `project/aml/*.md` | All present, plus this file | PASS | Stale or inaccurate passages: I-8 |
| R-LEG-1 | Complete legal knowledge map | `LEGAL_KNOWLEDGE_MAP.json`, `map/part-*.json` | `python3 -I tools/verify_map.py`: 780 concepts, 0 duplicate ids, 73 articles, 0 missing, **0 excerpts not verbatim, 0 not on the cited page** | PASS | |
| R-LEG-2 | Structure verified vs PDF; version/date preserved and displayed | `002_reference_data.sql:3-9`, `views/pdfpage.js:10` | `sha256sum blanqueo/assets/Blanqueado.pdf` = `6036b259…07d1` = `source/SHA256` = DB `source_documents.sha256`. UI shows "texto consolidado del BOE actualizado a 25 de noviembre de 2026 (documento original sin modificar)" | PASS | |
| R-LEG-3 | Every approved question supported by the PDF; pending amendments handled | `validate_questions.py:54-57` (verbatim excerpt check), `QUESTION_SCHEMA.md` (pending amendments rule) | A17: validator over the merged bank gives no errors other than the expected "must be PENDING" (the bank is post-QA). 17 approved questions touch pending-amendment concepts; 16 state the 2027 wording explicitly. The other one tests only content identical in both wordings and says so in its explanation | PASS | Legal correctness is also backed by the 259/259 blind simulation agreement (R-SIM-1) |
| R-BANK-1 | ≈1,000 validated questions with the target distribution | private bank, `QUESTION_BANK_COVERAGE.md` | A17: 986 APPROVED / 15 REJECTED / 4 REQUIRES_REVISION. Per module CH1 73, CH2 150, CH3 125, CH4 123, CH5 73, CH6 94, CH7 124, CH8 150, COMP 74: matches the report | PARTIAL | Priority S; shortfall of 14 is documented |
| R-BANK-2 | Coverage of material articles/concepts; no artificial inflation | same | Coverage report matches the bank. 16 concepts have no question: 15 marked `low` suitability, plus `C07-A46BIS-07` (art. 46 bis, a pending provision). 750 families for 986 questions, max 4 per family and 4 per concept | PASS | Uncovered: DF1–DF4, DT4, DT6 (amending/transitory provisions, documented) |
| R-BANK-3 | Full data model | `001_schema.sql:58-126`, `QUESTION_SCHEMA.md` | A17: no approved question is missing any required field (id, version, source_version, refs, pages, excerpt, family, timing, QA fields) | PASS | |
| R-BANK-4 | Question types incl. practical and cross-chapter | — | A17: single 538, multi 170, truefalse 147, matching 118, ordering 13; practice 521; cross-chapter 170 | PASS | Ordering is thin (13) |
| R-BANK-5 | Distractor quality; no position/length cues | `_option_order` (`003_engine.sql:176`) shuffles display order | A17: single-answer key letters are balanced (a 126 / b 145 / c 140 / d 127). However: **true/false key is "Falso" in 122 of 147 (83 %)**; the **correct option is the uniquely longest in 264 of 538 single-answer items (49 %, chance 25 %)**; in multi-answer items option id `a` is part of the key in 160/170 (see R-SEC-1) | PARTIAL | I-2, I-3, I-4 (Medium) |
| R-GEN-1 | Deterministic generation, no runtime AI | `004_selection.sql:4`, `012_topic_supply_fresh.sql:5`, seeds via `aml._h` (md5) | Code read. `git grep` finds no AI/HTTP calls (`openai`, `pg_net`, `http_request`) in frontend or migrations. Stress run A11 | PASS | |
| R-GEN-2 | Snapshot at start; never regenerated | `005_attempts.sql:78-120` (ids, versions, option order, time limit, grading_config, generation_meta) | pytest `test_timer_server_side_refresh_does_not_reset`, `test_pause_rules_and_cross_device_resume` (A1). A8: reload served the same question | PASS | |
| R-REP-1 | New/failed/reinforce/mastered; first attempt unseen; retry 60/30/10 | `004/012 _generate`, `EXAM_ENGINE.md §3` | pytest `test_first_exam_ch1_composition_and_no_leaks`, `test_retry_mix_after_failure`. A12: 5 failed CH2 retries → `failed` category 8 of 27 current (= round(27×0.30)) from retry 2 on | PASS | |
| R-REP-2 | No duplicates or family repeats; unlimited attempts; never easier after failures | same | A11: 0 duplicate ids, 0 family repeats in 3,014 exams. A12: 5 consecutive failed CH2 attempts accepted; mean difficulty per attempt 2.33/2.43/2.33/2.33/2.40 (fixed stage targets, not lowered) | PASS | "Never easier" holds by construction (difficulty targets do not depend on past results) and in A12; there is no permanent repo test |
| R-CUM-1 | Current/previous proportions, consistent rounding, spread previous material | `EXAM_ENGINE.md §2`, `002_reference_data.sql:12-22` | A11: 0 wrong splits. CH8 mean share of the most-used previous chapter 0.205 | PASS | |
| R-DIFF-1 | Five levels; per-stage difficulty and theory targets with fallback | `exam_configurations.difficulty_mix/theory_pct` | A11: CH2 and CH8 max deviation ≤ 2. FINAL max deviation 4/3/4/6 of 60 (recorded run: up to 7) | PARTIAL | Priority S; final-exam deviation documented. Advanced and practical questions stay the majority even at the worst recorded deviation |
| R-PASS-1 | Sequential unlock; ≥80 % total AND chapter; integer evaluation | `003_engine.sql:22` (`_unlocked`), `005_attempts.sql:135` (`_finalize`) | pytest `test_locked_chapter_rejected_by_backend`, `test_exact_threshold_passes_and_just_below_fails`, `test_current_chapter_rule_is_mandatory`. A7: CH3/FINAL/CH2 locked for a student who failed CH1 (`AML_LOCKED`) | PASS | |
| R-PASS-2 | Equal weights, no negative marking, all-or-nothing | `003_engine.sql:74` (`_grade`) | pytest `test_grading_single_multi_tf`, `test_grading_matching_ordering`, `test_timeouts_count_as_zero` | PASS | |
| R-PASS-3 | Unlock permanent; best score/history; backend-enforced; configurable | `008_admin.sql:147` (thresholds), `student_progress` | pytest `test_unlock_never_revoked_and_best_score_kept`, `test_full_pass_unlocks_next_and_is_idempotent` | PASS | |
| R-MAST-1 | Tracking at chapter/section/article/topic/concept/family/question/difficulty/type | `student_concept_mastery`, `student_question_history`, `007_dashboard.sql:63-99` | Code read. Dashboard exposes chapter, article, topic, concept, difficulty, type and theory/practice | PARTIAL | I-7 (Low): no section- or family-level aggregate is exposed; MASTERY_MODEL.md says a section aggregate exists |
| R-MAST-2 | Transparent deterministic mastery formula; never-evaluated ≠ low | `003_engine.sql:113` (`_mastery_value`), `MASTERY_MODEL.md` | pytest `test_mastery_formula`. Code matches the document (NULL when 0 exposures; UI shows "Sin evaluar") | PASS | |
| R-SR-1 | Spaced repetition 1/3/7/14/30 drives exams, review, dashboard | `003_engine.sql:125` (`_record_answer`) | pytest `test_spaced_repetition_intervals`, `test_practice_modes`. A7 screenshot: dashboard "Repaso recomendado" lists due concepts after one exam | PASS | |
| R-TIME-1 | Per-question timers with the default table; justified changes | `QUESTION_SCHEMA.md` time table; `time_limit_s` 10–300 check | A17: 30 approved questions deviate from their category default; all within ±30 s and all with a `time_note` | PASS | |
| R-TIME-2 | mm:ss, bar, 25 % warning, stronger in the last seconds, no aggressive sound | `views/runner.js` (tick) | A8: shows `01:30`; at 76 % elapsed the timer and bar get class `warn` and aria-live says "Queda un cuarto del tiempo"; in the last 4 s class `crit` and "Quedan 5 segundos"; 0 `<audio>` elements | PASS | |
| R-TIME-3 | Server-authoritative; continues with PDF, hidden tab, refresh, logout; clock-independent; retries never extend | `006_api.sql:44` (deadline set at reveal), `005_attempts.sql:18` (`_expire`) | A8: after a reload with the local system clock moved +2 h the timer showed 01:29 (server remaining, not reset, not affected by the clock); with the PDF open it kept counting (89 → 86 s) and the question stayed visible. pytest `test_late_submission_and_idempotency`, `test_expiry_while_absent_only_affects_revealed_question` | PASS | |
| R-TIME-4 | Configurable timing accommodations | `student_settings.time_factor` (1.00–3.00), `aml_admin_set_student` | A18 DB check: simulation accounts with factor 3.00 have every `time_limit_s` exactly ×3.00; normal accounts ×1.00 | PASS | |
| R-REC-1 | Server persistence; paused/abandoned states; immediate save; drafts never scored | `001_schema.sql:146-195`, `006_api.sql:64` (drafts only on revealed, never graded) | pytest `test_pause_rules_and_cross_device_resume`, `test_restart_records_abandoned_attempt_and_changes_exam` | PASS | |
| R-REC-2 | Refresh/logout/close/device change restore exactly | `_state`, `aml_get_attempt` | pytest cross-device test (second connection). A8 reload. Recorded: journey pause/resume | PASS | Logout specifically is covered by the equivalent "new session" path, not a separate browser test |
| R-REC-3 | "Guardar y continuar más tarde" only between questions, with explanation otherwise | `006_api.sql:122` (`AML_QUESTION_ACTIVE`), `runner.js` drawReady | A8/journey: no pause button while a question is active; backend refuses | PARTIAL | I-6 (Low): during an active question the button just disappears; no on-screen explanation |
| R-REC-4 | Concurrency protection; idempotent submit/finish | `_lock_attempt` (row lock), request ids, advisory lock on start | pytest `test_concurrent_submissions_two_tabs`, `test_late_submission_and_idempotency`, `test_full_pass_unlocks_next_and_is_idempotent` | PASS | |
| R-UX-1 | Focused exam UI; one question at a time; no early correctness | `views/runner.js` | A7 screenshot `1280-question.png`: chapter, "Pregunta 1 de 15", progress bar, type/kind/difficulty, mm:ss timer, "Consultar PDF". 37 API responses before the result contained **no** `correct`/`explanation`/`option_explanations`/`source_excerpt`/`is_correct`/`partial`/key fields | PASS | |
| R-UX-2 | Intentional confirm; no double submit; continue; restart only after a warning and recorded | `runner.js` (busy flag, persistent request id), `views/chapters.js:27-31` (confirm dialog) | A7: confirm disabled until answered. pytest restart/abandon test. Journey "Continuar examen" | PASS | |
| R-PDF-1 | Viewer: pages, search, zoom, full screen, chapter/article navigation, links, responsive | `js/pdfviewer.js` | A10: `#/pdf/20` opens page 20; zoom 903 → 992 px; chapter select (12 entries) and article select (96 entries) navigate; full-screen element set. Journey: search highlights, mobile overlay | PASS | |
| R-PDF-2 | PDF during exams without losing the question; timer continues; no auto-navigation; links in corrections; file unchanged | `runner.js togglePdf` (opens at page 1) | A8 (see R-TIME-3); journey: correction link opens the cited page; SHA-256 unchanged (R-LEG-2) | PASS | |
| R-RES-1 | Results page metrics, comparison, best score | `views/result.js`, `013_result_links_weakest.sql:5` | A7 screenshot `1280-result.png`: score, pass/fail, classification, correct/incorrect/timeouts, total and mean time, chapter %, comparison chart, best historical result | PASS | |
| R-RES-2 | Per-question review with key, explanations, article, page, time, topic, difficulty; filters | `views/result.js` | Journey asserts 15 reviews and filter partition. Screenshot shows filters by status/chapter/article/topic/difficulty | PASS | |
| R-RES-3 | Deterministic personalised recommendations | `013 _recommendations` | pytest `test_result_links_and_weakest_concepts`. Screenshot: articles to review with page links, weakest concepts, recurring errors | PASS | |
| R-DASH-1 | Dashboard: progress vs bank coverage, journey with 5 statuses, continue, review, activity, charts | `views/dashboard.js`, `views/chapters.js:5-11` | A7 390 px screenshot: progress, "Banco visto 15 de 986" kept separate from accuracy, journey statuses, recommended review, recent activity, evolution charts | PASS | |
| R-PRAC-1 | Repaso inteligente, Repasar mis errores, Práctica libre; practice never unlocks | `006_api.sql:161` | pytest `test_practice_modes`. Journey: review with immediate feedback, free-practice page | PASS | |
| R-FIN-1 | Final: unlock after 9, 60 q, every module, mostly advanced/practical, 85 %, report, printable summary, not a credential | `_unlocked`, FINAL config, `views/summary.js:30` | pytest `test_final_exam_unlock_and_coverage` (83.3 % fails, 85 % passes, 4–12 per module). A11: min 4 per module in 1,004 finals. Disclaimer present. Recorded: FINAL simulation passed | PASS | |
| R-UI-1 | Premium, accessible, colour never the only signal, responsive, keyboard and screen reader | `assets/app.css`, `questions.js` (text + icon badges) | A5 + A9: 0 axe violations. A7: horizontal overflow **0 px** at 390 px (dashboard, exams, syllabus, history, practice, PDF, result) and 1280 px. Keyboard only: login (5 Tabs to e-mail), "Empezar examen" reachable by Tab with a 2 px focus outline, all 15 CH1 questions answered and confirmed by keyboard (radio/checkbox Space, select ArrowDown, ordering buttons Enter). A6 focus-ring check | PASS | Tablet widths not separately captured; the 1280 and 390 px layouts and the iPhone 13 journey were |
| R-DB-1 | Entities, constraints, indexes, transactions, history, reversible migrations | `001_schema.sql`, `rollback/001_down.sql` | A13 up/down/up. pytest `test_question_versioning_preserves_history`. Schema read: FKs, CHECKs, unique indexes (one open exam per user) | PASS | Rollback is all-or-nothing (a single down script), as documented |
| R-SEC-1 | Own-data isolation; server-side keys/unlock/score/timer; no answers in bundles/storage/early payloads; admin protected; no surveillance | `005_attempts.sql:33` (`_lock_attempt`), `003_engine.sql:190` (`_public_question`), `009_grants.sql`, `010_allowlist.sql` | A14 privileges. A15 live anonymous denial. A7: no key fields in 37 pre-result responses; localStorage only `aml-dev-config`, `aml-auth`; sessionStorage empty after submit; attacks with the student token: admin overview → `AML_FORBIDDEN`, internal `_grade` → 404, foreign attempt id → `AML_NOT_FOUND`, locked chapters → `AML_LOCKED`. A16: none of 1,005 bank stems appears in any tracked file (1 explanation opening matches the law's own wording in the knowledge map, so it is not a key). No analytics or tracking code. pytest `test_other_user_cannot_access_attempt`, `test_no_direct_table_access_and_anon_denied` | PARTIAL | I-3 (Medium): option **ids** are sent in the question payload and are in the DOM (`input value`); in multi-answer items id `a` belongs to the key in 160/170 |
| R-RUNQA-1 | Pre-exam validation, bounded retries, logged, friendly failure | `004_selection.sql:221`, `005_attempts.sql:78-100`, `api.js` message for `no_valid_exam` | A12 `test_generation_failure_is_logged_and_bounded`: with only 10 of 15 CH1 questions active, `aml_start_exam` returns `no_valid_exam`, **one** `engine_errors` row `generation_failed` with **5** tries, no attempt created | PASS | This path has no test in the repo suite |
| R-POSTQA-1 | Atomic, idempotent post-exam verification; inconsistencies never finalised | `005_attempts.sql:135` | pytest `test_post_exam_verification_blocks_tampered_grade`, idempotent-finish test | PASS | |
| R-ADM-1 | Admin: coverage, statuses, rejected, disable, flagged, import, settings, errors, stats, QA export | `views/admin.js`, `008_admin.sql` | A9: admin page renders with 0 axe violations. Code read: coverage table (with per-status counts incl. REJECTED), disable/reactivate, student reports, import, thresholds, time factors, worst questions, engine errors, QA export. Journey reaches the admin page | PASS | Rejected questions appear as counts and in the export, not as a list |
| R-ADM-2 | Student reports → queue; no automatic answer change; audited correction of past results | `006_api.sql:247`, `008_admin.sql:124`, `008_admin.sql:170` | pytest `test_report_question_and_admin_queue`. A12 `test_admin_credit_question_audited`: student → `AML_FORBIDDEN`; reason < 10 chars → `AML_BAD_REQUEST`; credit turns 11/15 into 12/15, passed, CH2 unlocked, 1 `result_corrections` row, repeat call `unchanged`, shows in the QA export | PARTIAL | I-5 (Low): the correction has no admin UI (`api.admin.credit` is never called) and no test in the repo suite |
| R-TEST-1 | Unit + integration tests, executed | `supabase/tests/test_platform.py` | A1/A2 | PARTIAL | I-1 (Medium): the suite is not deterministic: 2 failures in 16 runs, caused by I-1 and **not** by the grace-window timing as TESTING_REPORT §1 guesses |
| R-TEST-2 | E2E journeys incl. mobile/desktop and attacks | `e2e/*.cjs` | A4, A5, A6, A7 (attacks through the browser session) | PASS | |
| R-TEST-3 | ≥1,000 generated exams per module, statistics, isolated data | `stress_generation.py` | A11 re-run for CH2, CH8, FINAL (1,005/1,005/1,004) on the isolated copy `aml_full_stress`. All 10 modules on the full bank are recorded in TESTING_REPORT §2b and `private/stress_report_real.json` (read: 0 invalid) | PASS | The other 7 modules were not re-run in this audit |
| R-SIM-1 | Independent exam agent answers from the PDF without the key; discrepancies adjudicated | `.claude/agents/exam-testing-agent.md`, `devserver/student_cli.py` | A18: 10 logs, 259 answers, all identical to the stored submissions and all graded correct; CH8 has 1 timed-out question with no answer | PASS | TESTING_REPORT says 260 answered/agreed; the data show 259 (I-8) |
| R-DONE-1 | Definition of done, limitations documented, no placeholders declared complete | docs | Docs read against the code and data | PARTIAL | I-8 (Low): documentation inaccuracies and stale status files |
| R-COST-1 | No paid AI API or recurring cost; existing hosting reused | — | No AI or HTTP calls in code (A16 grep); GitHub Pages + free-tier Supabase | PASS | Free-tier limits (pausing after inactivity) are an operational note in DEPLOYMENT.md |

## 3. Issues

None of these is Critical or High.

### I-1 (Medium): matching answers without `pairs` pass validation; intermittent test failure
`aml._answer_valid` (`003_engine.sql:56-62`) uses `if jsonb_typeof(p_answer->'pairs') <> 'object' then return false`. When the
key is missing, the condition is NULL rather than true. The function then loops over zero keys and returns **true**.
Any JSON object (for example `{"selected":["zzz"]}` or `{}`) is accepted for a matching question and stored as an incorrect answer
instead of being rejected with `AML_BAD_ANSWER`. Scores cannot be inflated, but a malformed client request silently costs
the student the question. It also makes `test_cannot_answer_unrevealed_or_future` fail whenever the first question of the
generated CH1 exam is a matching item (2 of 16 runs here). This is the "open item" in TESTING_REPORT §1.

Reproduction:
```sql
select aml._answer_valid('matching', '{"left":[{"id":"l1"}],"right":[{"id":"r1"}]}', '{"selected":["zzz"]}');  -- t (expected f)
select aml._answer_valid('matching', '{"left":[{"id":"l1"}],"right":[{"id":"r1"}]}', '{}');                    -- t (expected f)
```
Or run `python3 -m pytest project/aml/supabase/tests -q -x` repeatedly until `DID NOT RAISE AmlError` appears at `test_platform.py:198`.
Suggested fix: use `is distinct from 'object'` / `'array'` in every type check, and require at least one pair.

### I-2 (Medium): true/false key bias
122 of 147 approved true/false items (83 %) have "Falso" as the key; every module is between 67 % and 92 %.
A student who always answers "Falso" scores 83 % on this item type. Reproduction: count `correct[0]` over approved
`type = truefalse` items in `private/bank/questions.json`. Fix: rewrite part of the items as true statements (new versions plus blind QA).

### I-3 (Medium): option ids leak a statistical cue for multi-answer items
The display order is shuffled per attempt, but option ids are sent unchanged in the `aml_reveal_question` payload and
rendered as `<input value="a">`. In 160 of 170 approved multi-answer items, id `a` is in the key; in single-answer items
the ids are balanced. Reproduction: in the browser dev tools during an exam, inspect `.opts input` values (A7 logged
`a,c,d,b`); then count over the private bank how often `a` is in `correct` for `type = multi`.
Fix: relabel option ids randomly at import, or map them to per-attempt opaque ids in `_public_question`/`_grade`.

### I-4 (Medium): length cue in single-answer items
The correct option is the uniquely longest in 264 of 538 approved single-answer items (49 %; chance is 25 %). Partly
acknowledged in TESTING_REPORT §8. Reproduction: compare `len(text)` of the keyed option with the other options in
`private/bank/questions.json`. Fix: balance option lengths in the next revision cycle, and add a batch-level warning to
`validate_questions.py` (it already warns on position skew, line 108).

### I-5 (Low): audited result correction has no UI and no repo test
`aml_admin_credit_question` works (A12) but is only callable through the API, and `test_platform.py` does not cover it.

### I-6 (Low): no explanation of why pause is unavailable during an active question
The button is hidden; the explanation text exists only as the `AML_QUESTION_ACTIVE` API message.

### I-7 (Low): section- and family-level mastery not exposed
MASTERY_MODEL.md lists a section aggregate. `aml_dashboard` returns chapter, article, topic, concept, difficulty, type and kind only.

### I-8 (Low): documentation inaccuracies
* TESTING_REPORT §8 says "260 questions answered blind … agreed on all 260". The logs and DB show 259 answered (CH8 had 1 timeout).
* TESTING_REPORT §1 says 32 passed, §2c says 31; PROJECT_STATUS says 31. The suite now has 32 tests.
* TESTING_REPORT §1 attributes the intermittent failure to the grace-window test; the actual cause is I-1.
* PROJECT_STATUS "Remaining" still shows the stress run and simulations as in progress; IMPLEMENTATION_PLAN phases 4–11 are shown as pending or in progress.

### I-9 (Low): bytecode file tracked
`project/aml/tools/__pycache__/build_import.cpython-313.pyc` is still in `git ls-files` despite `__pycache__/` in `.gitignore`.
Fix: `git rm --cached` it.

### I-10 (Low): terse agent definitions
Only `legal-research-agent.md` has explicit Output and Acceptance-criteria sections.

### I-11 (Low): unhandled errors in two admin buttons
`views/admin.js:65-69` ("En revisión", "Error confirmado", "Descartar") await the RPC without `try/catch`. An error
would leave an unhandled rejection and no toast.

## 4. Remaining limitations
* **UNVERIFIED: the student's own Google login.** Her account is allowlisted (recorded); she must sign in once.
* **UNVERIFIED: GitHub Pages production** (`www.diegomini.com/blanqueo/`) until the owner merges PR #2. All browser tests
  used the same files served locally against the local API.
* **Live project: anonymous checks only.** I have no admin access. Recorded live evidence (owner admin login, the
  `role_check.sql` run, 986 questions imported) was not re-run by me. Local `aml_full` is assumed to match the live bank
  (TESTING_REPORT says it was verified by counts).
* **Google brand verification** is an owner action after the privacy and terms pages are live.
* **Bank size and mix**: 986 of ≈1,000 questions (CH1 73/75, CH4 123/125, CH5 73/75, CH6 94/100, CH7 124/125, COMP 74/75).
  Only 13 ordering items. Final-exam difficulty/theory mix deviates up to 6/60 in my run (7/60 recorded) because
  per-module coverage takes priority.
* **Item-writing cues** I-2, I-3, I-4 remain until the next revision cycle. The simulations showed no legal discrepancies,
  but some literal true/false items test little (TESTING_REPORT §8).
* **Whole repository is public on GitHub Pages**, including `project/aml/` (knowledge map, tools, synthetic test bank,
  dev server). No answer keys, private addresses or secrets were found there (A16). The real bank exists only in the
  private repository and the database.
* **Test data created by this audit** (all local): accounts `qa-*@test.local` and their attempts in `aml_full`, stress
  users in `aml_full_stress`, and the scratch DB `aml_qa_audit`. The dev server was restarted on `aml_full` with the
  original accounts plus `qa-*` accounts and is still running on 127.0.0.1:54321.


## 5. Resolution log (orchestrator, after the audit — not part of the independent verdict)
| Issue | Action | Evidence |
|---|---|---|
| I-1 (Medium) | **Fixed** — migration `014_answer_shape.sql` (`is distinct from` in every shape check), applied live and locally | regression test `test_answer_with_missing_field_is_rejected`; pytest **33 passed in 15/15 consecutive runs**; live check `_answer_valid(matching, {selected:…})` = false, `{pairs:…}` = true |
| I-2 (Medium) | **Fixed** — 47 true/false items rewritten as true statements by exam-designer-agent, each blind-reviewed by legal-qa-agent (5 needed a second round; Q-CH3-0120 needed exclusion fixes until r8). Keys now 72 Verdadero / 75 Falso | live count 72/147; TESTING_REPORT §2d regression |
| I-3 (Medium) | Open — option ids are not shown on screen (order is shuffled per attempt; the cue is only visible by inspecting the page source) | limitation, §4 |
| I-4 (Medium) | Open — length cue; to be reduced in the next content revision cycle | limitation, §4 |
| I-5 (Low) | Open — admin result correction available via RPC only | limitation |
| I-6 (Low) | **Fixed** — `runner.js`: during an active exam question the tool bar explains that saving is available as soon as the question is answered | — |
| I-7 (Low) | Open — documented | limitation |
| I-8 (Low) | **Fixed** — TESTING_REPORT (259 blind answers, 33 tests, cause of the intermittent failure), IMPLEMENTATION_PLAN and PROJECT_STATUS updated | — |
| I-9 (Low) | **Fixed** — all `__pycache__` untracked and ignored | `git ls-files \| grep -c pycache` = 0 |
| I-10 (Low) | Open — agent definitions work as used; not expanded | limitation |
| I-11 (Low) | **Fixed** — `views/admin.js` report buttons catch errors and show a toast | `node --check` OK |
