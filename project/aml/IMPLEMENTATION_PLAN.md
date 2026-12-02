# Implementation plan

## Findings that shaped the architecture (Phase 1)
* The existing site (`www.diegomini.com`) is a **static GitHub Pages** site: `index.html` plus two standalone pages.
  There was **no backend, database or user accounts** to reuse.
* The spec requires server-authoritative timers, hidden answer keys, backend-enforced unlocking and cross-device
  recovery, which a static site cannot provide. Decision (approved by the owner): keep GitHub Pages for the frontend and
  add one **free Supabase** project (Postgres + Auth). All business logic is SQL (`SECURITY DEFINER` functions).
* The repository is **public**. Decision (approved by the owner): question files with answer keys live only in a
  **private** repository (`aml-question-bank`, checked out at `project/aml/private/`, git-ignored here) and in the database.
* The PDF is the BOE consolidated text updated to **25-11-2026**; it contains amendments by RDL 44/2026 that only enter
  into force on **25-01-2027** (art. 46 bis new, art. 48 bis.6 deleted, art. 51.1.g reworded). Rule in `QUESTION_SCHEMA.md`.

## Layout
```
blanqueo/                      public frontend (GitHub Pages)
  index.html, assets/app.css, assets/Blanqueado.pdf, assets/pdf-index.json
  js/app.js (router, auth), js/api.js, js/ui.js, js/questions.js, js/pdfviewer.js, js/charts.js, js/views/*
  vendor/supabase, vendor/pdfjs  (pinned, with licences)
.claude/agents/                six specialist agents
project/aml/
  LEGAL_KNOWLEDGE_MAP.json     780 concepts, verified excerpts/pages
  source/                      per-page text of the PDF, SHA256
  supabase/migrations/         001–020 (schema, reference data, engine, selection, attempts, API, dashboard, admin, grants, … 015 opaque ids, 016 sections, 017 corrections, 018 safeupdate hotfix, 019 practice availability, 020 admin validation)
  supabase/rollback/           001_down.sql (full), 015_017_down.sql, 018_down.sql, 019_down.sql, 020_down.sql
  supabase/tests/              pytest integration suite, synthetic bank, stress test
  devserver/                   local Supabase-compatible endpoint for browser tests (never deployed)
  e2e/                         Playwright journeys
  tools/                       verify_map, plan_batches, validate_questions, blind, merge_bank, build_import, build_pdf_index, normalize_topics
  private/ (git-ignored)       question bank, QA records, batch plan  → private repository
  *.md                         this documentation
```

## Phases
| # | Phase | Status |
|---|---|---|
| 1 | Repository and infrastructure analysis | done |
| 2 | PDF analysis, knowledge map (4 parallel research agents, mechanical verification) | done |
| 3 | Educational architecture, schema, batch plan (40 batches) | done |
| 4–5 | Question generation + independent blind QA, revision loops, chapter consolidation | done — 1,012 questions, 993 approved, 100 % blind QA, all chapters consolidated; round-2 quality revisions |
| 6 | Platform: DB, API, frontend | done |
| 7 | Adaptive engine, runtime pre/post validation | done |
| 8 | Automated tests (pytest, Playwright, stress) | done — re-run on the complete bank (TESTING_REPORT §2b, §2c) |
| 9 | Independent student simulations (exam-testing-agent) | done — 10 exams, 259/259 blind answers agree; functional run all PASS (TESTING_REPORT §8) |
| 10 | Final QA audit (final-qa-agent) | done — round 1 RELEASE (conditional); round-2 independent re-audit **RELEASE**, 53 PASS / 4 PARTIAL, 0 Critical/High |
| 11 | Corrections and regression | done — migrations 013–017, true/false balance, length cues, coverage, audit fixes M-1/L-1/L-2/L-3 |
| 12 | Deployment docs (`DEPLOYMENT.md`) | done; deployment itself needs the owner's Supabase project |
