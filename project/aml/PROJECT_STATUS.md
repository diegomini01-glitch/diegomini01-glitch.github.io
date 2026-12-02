# Project status — Celia sin Límites (AML study platform)

_Last updated: 2026-11-30, after round 2 and the independent re-audit. This file is the single source of truth for resuming work in a new session._

## Done and verified
* **Architecture** — GitHub Pages (`/blanqueo/`) + free Supabase project `aml-learning-platform` (ref `ijbhellgemmlrseyacgx`, eu-west-1).
  Migrations **001–020 applied** on the live project (018 hotfix, 019–020 operational QA fixes, 2026-12-02) (015–017 on 2026-11-30, role check re-run). No paid services.
  Migrations 015–017: 015 opaque per-attempt option
  ids (audit I-3), 016 mastery by section (I-7), 017 audited result corrections with admin UI, preserved originals,
  rule-respecting unlocks and replayed mastery (I-5).
* **Access** — Google sign-in (PKCE). Database allowlist (`aml.allowed_users`) with the student account and the admin account
  (addresses only in the database, never in this repo). Owner admin login **tested OK** (2026-11-29). Live role check
  (`supabase/checks/role_check.sql`) PASS for student and non-allowlisted accounts.
* **Legal map** — 780 concepts, every excerpt verified verbatim on its page; pending amendments (RDL 44/2026) flagged.
* **Agents** — `.claude/agents/` (legal-research, exam-designer, legal-qa, platform-development, exam-testing, final-qa).
* **Frontend** — full platform, rebranded "Celia sin Límites"; privacy and terms pages; greeting by local time; centred layout.
* **Tests** — 54 pytest, Playwright journey / greeting-focus-centring / axe (0 violations, 22 pages) / phone-width overflow, 10,049-exam stress run on the final bank (see TESTING_REPORT.md).
* **Independent audit (round 2)** — FINAL_QA_REPORT.md: **RELEASE**, 53 PASS / 4 PARTIAL / 0 FAIL, 0 Critical/High.
* **PUBLISHED 2026-11-30** — PR https://github.com/diegomini01-glitch/diegomini01-glitch.github.io/pull/2 merged into `main` (commit 341c6ad)
  with the owner's approval. Live: https://www.diegomini.com/blanqueo/ (+ /privacidad/, /terminos/) — all HTTP 200, existing site
  files byte-identical, production login renders at 1440/390 px with no console errors, Google sign-in hands off correctly.

## Question bank (private repo `diegomini01-glitch/aml-question-bank`)
Progress is derived from committed files only:
```bash
python3 -I project/aml/tools/bank_status.py          # per-batch state, batches still to do, chapters consolidated
python3 -I project/aml/tools/merge_bank.py           # merged counts per chapter
```
**COMPLETE:** 43 batches (40 + 3 coverage batches of round 2), all 9 chapters consolidated; 1,012 questions, **993 approved**, all
imported and verified live (CH1 73, CH2 150, CH3 125, CH4 123, CH5 73, CH6 95, CH7 125, CH8 150, COMP 79); 769/780 concepts
covered (11 excluded with reasons in COVERAGE_DECISIONS.json); true/false keys 72 Verdadero / 75 Falso; correct single-answer
option uniquely longest in 32.2 % (was 49 %). Reports regenerated.

## How to resume in a NEW session (nothing is lost; nothing is redone)
1. Attach the private repo (`add_repo` diegomini01-glitch/aml-question-bank, push access), clone it to `/home/user/aml-question-bank`,
   then make `project/aml/private/` its worktree:
   ```bash
   git -C /home/user/aml-question-bank config core.worktree "$PWD/project/aml/private"
   git -C /home/user/aml-question-bank checkout -- .      # restores the bank files into project/aml/private/
   ```
2. `python3 -I project/aml/tools/bank_status.py --todo` lists the batches still to do and the step to resume at
   (`needs-qa`, `needs-revise`, `not-started`). Run the generation workflow ONLY for those batch ids, chapter by chapter,
   sequentially within a chapter (designer → blind legal QA → revise, max 3 rounds), then the chapter consolidation
   (`legal-qa-agent`, writes `bank/qa/<CH>.consolidation.json`) for every chapter listed as pending.
   Existing files are never overwritten: revisions are `<batch>.vN.json`, reviews `<batch>.rN.json`.
3. After each batch or chapter: `merge_bank.py` → `build_import.py --bank project/aml/private/bank --out project/aml/private/bank-import.json`
   → `import_supabase.py ijbhellgemmlrseyacgx project/aml/private/bank-import.json` (idempotent: unchanged versions are skipped,
   changed content for an existing version is reported as a conflict and never overwritten) → commit + push the private repo.
   The import needs the Supabase access token saved as a network secret for `api.supabase.com` on the environment
   "AML study platform" (already saved; it is injected by the proxy, never stored in files).
4. Then the remaining steps below, in order.

## INCIDENT 2026-12-01 — exam start failed in production (hotfix deployed 2026-12-02)
* Symptom: "Ha ocurrido un error. Inténtalo de nuevo." on «Empezar: Capítulo I» / «Empezar examen». API logs: 7 × `POST
  /rest/v1/rpc/aml_start_exam` → HTTP 400 (2026-12-01 18:38–19:31 UTC, iPhone), Postgres log "UPDATE requires a WHERE clause".
* Root cause: Supabase loads the `safeupdate` extension in REST API (PostgREST) sessions; `aml._generate` (migration 012) ran six
  `update _aml_cand set …` statements without WHERE on its temporary table. Affected every user and device, and every exam and
  practice start (chapter exams, final exam, Repaso inteligente, Repasar mis errores, Práctica libre). Login/dashboard unaffected.
* Why tests missed it: no test ran a signed-in call through the production REST API. Local Postgres, the dev API, pytest, the
  stress runs and the Management-API/SQL checks (role checks, audits) all use connections without `safeupdate`; the release
  check of the deployed site covered only anonymous access, the login page and the Google redirect (Google-only login, no
  production QA account).
* Fix: migration `018_safeupdate_generate.sql` (`where true` on those six statements; otherwise byte-identical), independently
  verified before deployment (parser-based check of all 77 functions, pytest 56 passed), deployed 2026-12-02; production
  definition verified; role check PASS; privileges unchanged. Rollback: `supabase/rollback/018_down.sql`.
  Regression: `tools/check_safeupdate.py` + `supabase/tests/test_safeupdate.py`.
* Data: failed starts rolled back completely — 0 attempts and 0 engine errors in production; the student's state unchanged.
* DONE 2026-12-02: production verification with QA accounts (both exam-start buttons and all practice starts: HTTP 200);
  independent operational audit (OPERATIONAL_QA_REPORT.md): 21 findings fixed (migrations 019–020 + frontend, PR #3 merged),
  production retest verdict OPERATIONAL for Chromium. QA accounts, sessions, allowlist entries and all QA data removed
  (production: 2 users, 2 allowlist rows, 0 QA records; 993 questions served). QA passwords/session files deleted.
* DONE 2026-12-02: targeted production verification of Chapters VI–VIII, COMP and the FINAL (QA account with CH1–CH5 seeded as
  passed): all modules and the FINAL passed (96,7 %), locks/timers/grading/persistence verified; findings F-1..F-5, F-7 fixed
  (PR #4, frontend only) and retested in production — verdict OPERATIONAL (Chromium). QA account and all its records removed.
* OWNER: manual checklist (OPERATIONAL_QA_REPORT.md §6) — real Google login and exam start on iPhone Safari/Chrome, Android,
  Firefox/Edge/Safari desktop; then disable the Email provider and revoke the temporary Supabase access token.

## Bug OPQA-B1 (Medium) — «Repasar mis errores» with nothing to review (fix prepared 2026-12-02, NOT deployed)
* Symptom: a student who never failed a question pressed «Empezar repaso de errores» and got "No ha sido posible generar un
  examen válido…" plus an `engine_errors` row (`generation_failed`, `empty practice set`).
* Fix: migration `019_practice_availability.sql` (new `aml._practice_pool`, new RPC `aml_practice_availability`,
  `aml_start_practice` raises `AML_NO_MISTAKES` / `AML_NO_QUESTIONS` for empty pools and flags shorter sessions) +
  frontend (`#/errores` empty state with links to Repaso inteligente and Exámenes, error messages, shorter-session notice).
  Rollback: `supabase/rollback/019_down.sql`. Tests: TESTING_REPORT.md §2h. Pending: owner approval, apply 019 to production,
  publish the frontend (the frontend tolerates a database without 019).

## Operational audit fixes B-02…B-21 (prepared 2026-12-02, NOT deployed)
* Frontend: admin page renders every section (B-02), readable coverage (B-20), Spanish validation for thresholds / time factor /
  import (B-08, B-09, B-10), confirmed-error dialog matches the rule (B-21); PDF toggle label (B-04) and remaining time over the
  phone PDF overlay (B-05); offline submit and offline view loads show «Sin conexión…» (B-06, B-07); consistent «pendientes de
  repaso» / «por reforzar» wording and singulars (B-11); single «Aprobado» (B-12); legal pages without inline style (B-13);
  accessible mobile menu (B-14); «Tu sesión ha caducado…» on the login page (B-15); one route render per load (B-16); no draft
  after confirming (B-18); not-found offers Inicio / Mis resultados (B-19).
* Backend: migration `020_admin_validation.sql` (create or replace only; rollback `supabase/rollback/020_down.sql`). B-03 is fixed
  by 019 (verified by test). The frontend tolerates a database without 019/020 (B-21 enforcement needs 020).
* Tests: TESTING_REPORT.md §2i. Pending: owner approval, apply 019 + 020 to production, publish the frontend, retest.

## Release check (2026-11-30, owner approved publication)
* Both repositories clean and identical to GitHub; PR #2 mergeable into `main`.
* Public repo (all tracked files + full branch history): no answer-key data, none of the 1,012 question texts, no secrets (only the
  publishable key), no private e-mail addresses (only placeholders/test domains, the published contact, and the owner's GitHub
  identity in 4 commits that were already on `main`).
* Production DB: 993 approved questions served; allowlist 1 student + 1 admin; the student has not signed in yet (no settings row
  → default time factor 1.00, no attempts, no progress); 0 attempts/results/corrections in the whole project.
* Existing website: the PR changes nothing outside `blanqueo/`, `project/`, `.claude/` except adding `.gitignore`; no Liquid syntax
  in new files (Jekyll-safe); no `_`/`.`-prefixed files under `blanqueo/`.
* Post-audit fixes re-verified: overflow.cjs OK (M-1); journey OK twice on one shared DB (L-1); page title + single announcement on
  navigation, no app-wide aria-live, axe 0 violations (L-3); greeting OK; pytest 54 passed.
* Paid services: none. GitHub Pages (free) + Supabase project on the free plan; the API token used has no billing/add-on/
  custom-domain permissions.
* Future enhancement (owner-accepted limitation): reduce the "absolute wording" answer cue (QUESTION_BANK_QA_REPORT.md
  §Answer-pattern checks; FINAL_QA_REPORT.md M-2).

## Remaining (in order)
1. ~~Bank, imports, reports, real-bank re-runs, simulations, round-1 audit and fixes~~ DONE.
2. ~~Round 2 (owner request): length cues, literal true/false, coverage of uncovered concepts, opaque option ids (015), section
   mastery (016), audited result correction (017), agent definitions, independent re-audit~~ DONE; audit findings M-1, L-1,
   L-2, L-3 fixed afterwards (see FINAL_QA_REPORT.md §Resolution log).
3. Future enhancement (accepted by the owner, not blocking): a content round on the "absolute words" cue (audit M-2).
4. ~~Approve and merge the PR~~ DONE. Owner: Google brand verification (DEPLOYMENT.md §1b); student's first login; revoke the
   Supabase access token (nothing in the published site depends on it); e-mail provider verified disabled on 2026-11-30.

## Not verifiable from this environment
* The student's own Google login (her account is allowlisted; she must try it).
* Google brand verification (owner action, after the pages are live).
