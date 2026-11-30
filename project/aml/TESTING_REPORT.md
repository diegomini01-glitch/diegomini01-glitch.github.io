# Testing report

_Status (2026-11-30): all suites executed against the synthetic TEST bank **and re-run against the complete validated bank
(986 approved questions)**. Independent exam-testing-agent simulations: see §8._

All results below were produced by actually running the tests in this repository's environment
(Postgres 16 locally with a Supabase auth stub; Chromium via Playwright). Nothing is reported as passed without execution.

## 1. Database integration tests — `supabase/tests/test_platform.py`
`python3 -m pytest project/aml/supabase/tests -q` → **30 passed** (≈6 s), repeated ≈30 times.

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

**Open item:** one unidentified failure occurred once in ≈25 consecutive runs while the CPU was saturated by the stress
generator; it could not be reproduced in 20 further runs (8 of them under the same load). Most likely the grace-window
test, which has a 1 s timing margin. Future runs should be captured with `-rA` to identify it.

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
* `pytest -rA` — **31 passed** (8.6 s).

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

## 7. Not yet executed
* exam-testing-agent independent exam simulations (legal correctness through the student API, without answer keys).
* Anything on the real Supabase project (needs the owner's account): UNVERIFIED until deployment.
