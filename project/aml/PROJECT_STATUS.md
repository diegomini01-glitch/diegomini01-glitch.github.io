# Project status — Celia sin Límites (AML study platform)

_Last updated: 2026-11-30 (round 2 started). This file is the single source of truth for resuming work in a new session._

## Done and verified
* **Architecture** — GitHub Pages (`/blanqueo/`) + free Supabase project `aml-learning-platform` (ref `ijbhellgemmlrseyacgx`, eu-west-1).
  Migrations **001–014 applied** on the live project. No paid services.
  Migrations **015–017 written and tested locally, NOT applied live** (pending owner review): 015 opaque per-attempt option
  ids (audit I-3), 016 mastery by section (I-7), 017 audited result corrections with admin UI, preserved originals,
  rule-respecting unlocks and replayed mastery (I-5).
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
1. ~~Bank, import, reports~~ DONE. ~~Real-bank re-runs~~ DONE (TESTING_REPORT §2b/§2c). ~~exam-testing simulations~~ DONE (§8).
2. ~~final-qa-agent audit~~ DONE: **RELEASE (conditional)**, 0 Critical/High; fixes for I-1, I-6, I-8, I-9, I-11 applied (migration 014).
3. ~~True/false key rebalancing (audit I-2)~~ DONE: 72 Verdadero / 75 Falso, imported live; release-candidate regression all
   green (TESTING_REPORT §2d).
4. ROUND 2 (owner request 2026-11-30), IN PROGRESS:
   a. Content (workflow wf_1cebccd3-746): length-cue fixes for 104 single-answer items and ≤4 literal true/false items per
      chapter (work list `private/revision_round2.json`), new questions for relevant uncovered concepts (new batches CH1-B04,
      CH6-B05, CH7-B06, COMP-B04, ids from …-0601), blind legal QA + one re-revision round. Resume: `bank_status.py`; merge now
      keeps serving the last APPROVED version while a newer one is pending, so an unfinished review never removes a question.
   b. Platform (platform-development-agent): opaque per-attempt option ids, section mastery, audited admin result correction
      → new migrations 015+ (to be applied live after review).
   c. Agent definitions completed (done).
   d. Then: import, full regression, independent final-qa-agent re-audit, reports.
5. Owner: review and merge the PR; Google brand verification (DEPLOYMENT.md §1b); student's first login; revoke the Supabase
   access token; confirm the e-mail provider stays disabled.

## Not verifiable from this environment
* The student's own Google login (her account is allowlisted; she must try it).
* Google brand verification (owner action, after the pages are live).
