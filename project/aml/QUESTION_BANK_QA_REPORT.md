# Question bank QA report

Every question version was reviewed by `legal-qa-agent`, which first answered it **blind** (`tools/blind.py`: the answer key is hidden until the reviewer's own answers are saved),
then checked references, verbatim excerpt, distractors, ambiguity, chapter placement, difficulty, timing and Spanish. Revised versions were reviewed again from scratch.
Chapter consolidation reviews then checked each chapter as a whole for near-duplicates and answer leakage.

## Totals

* Question ids created: **1012**; reviewed: **1012** (100 %).
* Final status — APPROVED: **993**, REJECTED: **15**, REQUIRES_REVISION (unresolved after 3 rounds, not served): **4**, PENDING: **0**.
* Verdict at first review — APPROVED: 858, REQUIRES_REVISION: 149, REJECTED: 5.
* Review records: 1402 (including re-reviews and consolidation decisions).
* Blind answers compared with the proposed key: 1392; disagreements: **0** (0 %).
* Issues by severity: minor: 559, major: 178, info: 143, critical: 3, low: 3.

## Most frequent critical/major issue areas

| Field | Count |
|---|---:|
| exclusive_with | 106 |
| stem | 12 |
| duplication | 10 |
| subsection | 9 |
| options | 8 |
| source_excerpt | 6 |
| scenario | 5 |
| concept_id | 3 |
| pdf_pages | 2 |
| right | 2 |
| explanation | 2 |
| time_limit_s | 2 |

## Per module

| Module | Ids | Approved | Rejected | Unresolved | Revised at least once |
|---|---:|---:|---:|---:|---:|
| Capítulo I | 80 | 73 | 7 | 0 | 24 |
| Capítulo II | 150 | 150 | 0 | 0 | 57 |
| Capítulo III | 125 | 125 | 0 | 0 | 34 |
| Capítulo IV | 125 | 123 | 1 | 1 | 35 |
| Capítulo V | 75 | 73 | 1 | 1 | 17 |
| Capítulo VI | 101 | 95 | 6 | 0 | 48 |
| Capítulo VII | 126 | 125 | 0 | 1 | 35 |
| Capítulo VIII | 150 | 150 | 0 | 0 | 52 |
| Complementario | 80 | 79 | 0 | 1 | 20 |

Full per-question records (independent answer, issues, reviewer, date) are in the private repository (`bank/qa_records.json`)
and in the database table `aml.question_validation_records` (Administración → Exportar informe QA).

## Answer-pattern checks (approved questions)

| Check | Result | Chance level |
|---|---:|---:|
| True/false keys «Verdadero» / «Falso» | 72 / 75 | 50 / 50 |
| Single answer: correct option is uniquely the longest | 32 % (175/543) | 25 % |
| Single answer: "skip absolute wording, pick the longest" heuristic | 45 % (242/543) | 25 % |
| Multi answer: items whose key includes stored option id «a» | 161/171 | — |

Stored option ids are never sent to the browser: every attempt uses random per-question tokens and its own shuffled order (migration 015), so the stored-id pattern in the last row is not visible to the student.
