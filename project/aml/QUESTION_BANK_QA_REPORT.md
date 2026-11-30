# Question bank QA report

Every question version was reviewed by `legal-qa-agent`, which first answered it **blind** (`tools/blind.py`: the answer key is hidden until the reviewer's own answers are saved),
then checked references, verbatim excerpt, distractors, ambiguity, chapter placement, difficulty, timing and Spanish. Revised versions were reviewed again from scratch.
Chapter consolidation reviews then checked each chapter as a whole for near-duplicates and answer leakage.

## Totals

* Question ids created: **1005**; reviewed: **1005** (100 %).
* Final status — APPROVED: **986**, REJECTED: **15**, REQUIRES_REVISION (unresolved after 3 rounds, not served): **4**, PENDING: **0**.
* Verdict at first review — APPROVED: 852, REQUIRES_REVISION: 148, REJECTED: 5.
* Review records: 1250 (including re-reviews and consolidation decisions).
* Blind answers compared with the proposed key: 1240; disagreements: **0** (0 %).
* Issues by severity: minor: 467, major: 171, info: 37, critical: 3, low: 1.

## Most frequent critical/major issue areas

| Field | Count |
|---|---:|
| exclusive_with | 106 |
| stem | 11 |
| duplication | 10 |
| subsection | 9 |
| source_excerpt | 6 |
| options | 5 |
| scenario | 4 |
| concept_id | 3 |
| pdf_pages | 2 |
| right | 2 |
| explanation | 2 |
| left/right | 2 |

## Per module

| Module | Ids | Approved | Rejected | Unresolved | Revised at least once |
|---|---:|---:|---:|---:|---:|
| Capítulo I | 80 | 73 | 7 | 0 | 16 |
| Capítulo II | 150 | 150 | 0 | 0 | 32 |
| Capítulo III | 125 | 125 | 0 | 0 | 25 |
| Capítulo IV | 125 | 123 | 1 | 1 | 19 |
| Capítulo V | 75 | 73 | 1 | 1 | 9 |
| Capítulo VI | 100 | 94 | 6 | 0 | 37 |
| Capítulo VII | 125 | 124 | 0 | 1 | 21 |
| Capítulo VIII | 150 | 150 | 0 | 0 | 41 |
| Complementario | 75 | 74 | 0 | 1 | 4 |

Full per-question records (independent answer, issues, reviewer, date) are in the private repository (`bank/qa_records.json`)
and in the database table `aml.question_validation_records` (Administración → Exportar informe QA).
