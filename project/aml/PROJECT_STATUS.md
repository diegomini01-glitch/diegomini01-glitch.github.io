# Project status — Celia sin Límites (AML study platform)

_Last updated: 2026-11-30 01:15 UTC. This file is the single source of truth for resuming work in a new session._

## Done and verified
* **Architecture** — GitHub Pages (`/blanqueo/`) + free Supabase project `aml-learning-platform` (ref `ijbhellgemmlrseyacgx`, eu-west-1).
  Migrations **001–013 applied** on the live project. No paid services.
* **Access** — Google sign-in (PKCE). Database allowlist (`aml.allowed_users`) with the student account and the admin account
  (addresses only in the database, never in this repo). Owner admin login **tested OK** (2026-11-29). Live role check
  (`supabase/checks/role_check.sql`) PASS for student and non-allowlisted accounts.
* **Legal map** — 780 concepts, every excerpt verified verbatim on its page; pending amendments (RDL 44/2026) flagged.
* **Agents** — `.claude/agents/` (legal-research, exam-designer, legal-qa, platform-development, exam-testing, final-qa).
* **Frontend** — full platform, rebranded "Celia sin Límites"; privacy and terms pages; greeting by local time; centred layout.
* **Tests** — 31 pytest, Playwright journey + greeting/focus/centring, axe (0 violations), 10,049-exam stress run (see TESTING_REPORT.md).
* **PR** — draft https://github.com/diegomini01-glitch/diegomini01-glitch.github.io/pull/2 — **do not merge before the final audit passes.**

## Question bank (private repo `diegomini01-glitch/aml-question-bank`)
Progress is derived from committed files only:
```bash
python3 -I project/aml/tools/bank_status.py          # per-batch state, batches still to do, chapters consolidated
python3 -I project/aml/tools/merge_bank.py           # merged counts per chapter
```
**COMPLETE (01:00 UTC):** 40/40 batches, all 9 chapters consolidated; 1,005 questions, **986 approved**, all imported and
verified live (CH1 73, CH2 150, CH3 125, CH4 123, CH5 73, CH6 94, CH7 124, CH8 150, COMP 74). Reports regenerated.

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

## Remaining (in order)
1. ~~Bank, import, reports~~ DONE.
2. Real-bank re-runs: E2E journey OK, greeting/focus/centring OK, axe 0 violations, pytest 31 passed (01:05 UTC);
   stress run on the full bank in progress (`--db aml_full_stress`, report in `private/stress_report_real.json`).
3. IN PROGRESS (workflow wf_ace566e1-c7f; logs in `private/sim/`; accounts `sim-<module>@test.local` on local DB `aml_full`). `exam-testing-agent`: independent exams per chapter + final through the student API (`devserver/student_cli.py`, without
   reading answer keys); adjudicate discrepancies with `legal-qa-agent`; fix and re-test.
4. `final-qa-agent`: requirement-by-requirement audit → `FINAL_QA_REPORT.md` (traceability matrix); fix Critical/High; regression.
5. Owner, after the audit: review and merge the PR; Google brand verification (DEPLOYMENT.md §1b); student's first login;
   revoke the Supabase access token.

## Not verifiable from this environment
* The student's own Google login (her account is allowlisted; she must try it).
* Google brand verification (owner action, after the pages are live).
