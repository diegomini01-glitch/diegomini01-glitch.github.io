# Requirements (traceable)

Source: the project master prompt (sections §1–§36). Each requirement has an ID used by `FINAL_QA_REPORT.md`.
Priority: M = mandatory, S = should (educational target that may fall back with documentation).

| ID | § | Requirement | P |
|---|---|---|---|
| R-INT-1 | 2 | Platform lives under a dedicated route of the existing site (`/blanqueo/`) without changing other pages | M |
| R-INT-2 | 2 | Student signs in with an account; no exposure of credentials, keys or existing data; no destructive DB changes | M |
| R-INT-3 | 2 | Reuse existing infrastructure; no unnecessary services/dependencies; documented decisions | M |
| R-AGT-1 | 3 | Six reusable subagents in `.claude/agents/` with roles, inputs, outputs, acceptance criteria | M |
| R-AGT-2 | 3,33 | No self-certification: designer never approves; QA reviews 100 % independently and blind; re-review after revision | M |
| R-DOC-1 | 4 | Persistent progress/plan/coverage/QA/testing/final-QA documents | M |
| R-LEG-1 | 4,5 | Complete legal knowledge map with chapter/section/article/subsection/topic/concept/page/source text | M |
| R-LEG-2 | 5,31 | Structure verified against the PDF; no invented chapters; numbering preserved; version/date preserved and displayed | M |
| R-LEG-3 | 31 | Every approved question supported by the PDF; thresholds, deadlines, authorities, exceptions verified; pending amendments handled | M |
| R-BANK-1 | 6 | ≈1,000 validated questions with the target distribution per module (or documented redistribution) | S |
| R-BANK-2 | 6,9 | Coverage of every materially relevant article/concept; meaningful variation, no artificial inflation | M |
| R-BANK-3 | 7 | Full question data model incl. stable ids, versions, family, refs, excerpt, timing, QA fields | M |
| R-BANK-4 | 8 | Question types: single, multi, true/false, matching, ordering, practical and cross-chapter scenarios | M |
| R-BANK-5 | 9 | Distractor quality, no answer-position/length cues, legal distinctions tested | M |
| R-GEN-1 | 10 | Dynamic deterministic generation (no runtime AI) using the listed inputs | M |
| R-GEN-2 | 10 | Snapshot stored at start (ids, versions, order, option order, timing, grading); never regenerated | M |
| R-REP-1 | 11 | Distinguish new / failed / reinforce / mastered; first attempt unseen; retry 60/30/10; documented fallback | M |
| R-REP-2 | 11 | No duplicate question; no near-identical family repetition; unlimited attempts; never easier after failures | M |
| R-CUM-1 | 12 | Current/previous proportions per module with a consistent rounding rule; prioritised, spread previous material | M |
| R-DIFF-1 | 13 | Five difficulty levels; per-stage difficulty and theory/practice targets with documented fallback | S |
| R-PASS-1 | 14 | Sequential unlocking; ≥80 % total AND ≥80 % current chapter; exact integer evaluation; classifications | M |
| R-PASS-2 | 14 | Equal weights, no negative marking, all-or-nothing for multi/matching/ordering; partial shown only as feedback | M |
| R-PASS-3 | 14 | Unlock permanent, best score/date/history kept, backend-enforced, thresholds configurable | M |
| R-MAST-1 | 15 | Per-student tracking at chapter/section/article/topic/concept/family/question/difficulty/type with the listed counters | M |
| R-MAST-2 | 15 | Transparent, deterministic, tested mastery formula 0–100; never-evaluated ≠ poorly understood | M |
| R-SR-1 | 16 | Spaced repetition 1/3/7/14/30 adaptive; drives exams, review mode, recommendations, dashboard | M |
| R-TIME-1 | 17 | Per-question timers with the default table; justified adjustments | M |
| R-TIME-2 | 17 | Timer UI: mm:ss, bar, warning at 25 %, stronger in last seconds, no aggressive sound | M |
| R-TIME-3 | 17 | Server-authoritative; continues with PDF open, tab hidden, refresh, logout; clock changes irrelevant; retries never extend | M |
| R-TIME-4 | 17 | Configurable timing accommodations | S |
| R-REC-1 | 18 | Server persistence of all attempt state; states incl. paused/abandoned; answers saved immediately; drafts never scored | M |
| R-REC-2 | 18 | Refresh / logout / close / device change restore exactly; only the revealed question can expire while absent | M |
| R-REC-3 | 18 | "Guardar y continuar más tarde" only between questions, with explanation otherwise | M |
| R-REC-4 | 18 | Concurrency protection, idempotent submit and finish | M |
| R-UX-1 | 19 | Focused exam UI (chapter, n/N, progress, type, timer, PDF, pause); one question at a time; no early correctness | M |
| R-UX-2 | 19 | Intentional confirm; no double submission; "Continuar examen"; restart only after warning and recorded | M |
| R-PDF-1 | 20 | Integrated viewer: pages, search, zoom, full screen, chapter/article navigation, direct page links, responsive | M |
| R-PDF-2 | 20 | PDF during exams without losing the question; timer continues; no auto-navigation to answers; links in corrections; file unchanged | M |
| R-RES-1 | 21 | Results page with all listed metrics, comparison with previous attempts, best score | M |
| R-RES-2 | 21 | Per-question review with answer, key, explanations, article, page link, time, topic, difficulty; listed filters | M |
| R-RES-3 | 21 | Deterministic personalised recommendations and actions | M |
| R-DASH-1 | 22 | Dashboard: overall progress (distinct from bank coverage), journey with 5 statuses and card data, continue, review, activity, evolution charts | M |
| R-PRAC-1 | 23 | Repaso inteligente, Repasar mis errores, Práctica libre (filters, timed/untimed); practice never unlocks; separate records feeding mastery | M |
| R-FIN-1 | 24 | Final exam: unlock after 9 modules, 60 q, coverage of every module, mostly advanced/practical, 85 %, report, printable summary, not a credential | M |
| R-UI-1 | 25 | Premium, consistent, accessible design; colour never the only signal; responsive desktop/tablet/mobile; keyboard and screen-reader support | M |
| R-DB-1 | 26 | Persistent model with the listed entities, constraints, indexes, transactions, history preservation, reversible migrations | M |
| R-SEC-1 | 27 | Own-data isolation; server-side keys/unlock/score/timer; no answers in bundles, storage or early payloads; admin protected; no surveillance | M |
| R-RUNQA-1 | 28 | Automatic pre-exam validation with bounded retries and logged, user-friendly failure | M |
| R-POSTQA-1 | 29 | Automatic atomic, idempotent post-exam verification; inconsistencies never finalised | M |
| R-ADM-1 | 30 | Admin: coverage, statuses, rejected, disable, flagged, import, settings, technical errors, stats, QA export | M |
| R-ADM-2 | 30 | Student reports → review queue; no automatic answer change; audited correction of past results | M |
| R-TEST-1 | 32 | Unit + integration tests for the listed areas, executed | M |
| R-TEST-2 | 32 | End-to-end browser journeys incl. mobile/desktop and attack attempts | M |
| R-TEST-3 | 32 | ≥1,000 generated exams per module over synthetic profiles with statistical checks, isolated data | M |
| R-SIM-1 | 33 | Independent exam-testing agent answers from the PDF without the key; discrepancies adjudicated | M |
| R-DONE-1 | 34,35 | Definition of done, deliverables, remaining limitations documented, no placeholder features declared complete | M |
| R-COST-1 | 35 | No paid AI API or recurring cost; existing hosting reused | M |
