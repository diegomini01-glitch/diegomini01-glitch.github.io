# Project status

_Last updated: 2026-11-29 (session 1)._

## Done and verified
* **Phase 1** — repository analysed (static GitHub Pages, no backend/auth, public repo). Architecture approved:
  GitHub Pages + free Supabase; answer keys only in a private repository.
* **Phase 2** — `LEGAL_KNOWLEDGE_MAP.json`: 780 concepts, all 73 articles + 22 disposiciones + Preámbulo;
  every excerpt verified verbatim on its cited page (`tools/verify_map.py`: 0 errors). Pending amendments (RDL 44/2026,
  in force 25-01-2027) flagged on 13 concepts. Topics normalised to article level.
* **Agents** — `.claude/agents/`: legal-research, exam-designer, legal-qa, platform-development, exam-testing, final-qa.
* **Question pipeline** — batch plan (40 batches / 1,000 questions), mechanical validator, blind-review tool, merge tool,
  import builder. Chapter I pilot: 75/75 approved after independent review (round 1: 58 approved, 12 revise, 5 rejected →
  replaced and re-reviewed); 100 % blind-answer agreement.
* **Backend** — migrations 001–009 (schema, engine, selection, attempts, API, dashboard, admin, grants) + rollback.
* **Frontend** — `/blanqueo/`: login/reset, dashboard, temario, exámenes, runner (server timer, pause rules, PDF panel),
  results + review + recommendations, repaso inteligente, errores, práctica libre, historial, resumen imprimible, admin, PDF viewer.
* **Tests** — 30 pytest integration tests pass; Playwright journey passes (desktop + iPhone 13, 0 console errors);
  generation stress test running at 1,000 exams per module.

## Private bank
* `diegomini01-glitch/aml-question-bank` (verified private) is checked out with its worktree at `project/aml/private/`;
  `tools/backup_bank.sh` commits and pushes it every 10 minutes during generation.

## In progress
* Question generation + independent QA for CH2–CH8 and COMP (workflow running), then chapter consolidation.

## Remaining (in order)
1. Merge the final bank; generate `QUESTION_BANK_COVERAGE.md` and `QUESTION_BANK_QA_REPORT.md`.
2. Final push of the private bank (backups already pushed every 10 min).
3. Re-run pytest/stress/E2E with the real bank imported locally.
4. exam-testing-agent: independent exams per chapter + final through the student API; adjudicate discrepancies.
5. final-qa-agent: requirement-by-requirement audit → `FINAL_QA_REPORT.md`; fix Critical/High; regression.
6. Owner: create the Supabase project and follow `DEPLOYMENT.md` (cannot be done from this session: needs the owner's account).

## Not verifiable from this environment (explicitly UNVERIFIED until deployed)
* Behaviour on the real Supabase project (PostgREST/GoTrue versions, statement timeout, e-mail delivery for password reset).
  Locally the exact same SQL runs on Postgres 16 behind a Supabase-compatible test endpoint.
