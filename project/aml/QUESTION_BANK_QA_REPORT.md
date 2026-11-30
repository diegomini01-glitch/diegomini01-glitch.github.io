# Question bank QA report

Every question version was reviewed by `legal-qa-agent`, which first answered it **blind** (`tools/blind.py`: the answer key is hidden until the reviewer's own answers are saved),
then checked references, verbatim excerpt, distractors, ambiguity, chapter placement, difficulty, timing and Spanish. Revised versions were reviewed again from scratch.
Chapter consolidation reviews then checked each chapter as a whole for near-duplicates and answer leakage.

## Totals

* Question ids created: **1005**; reviewed: **1005** (100 %).
* Final status — APPROVED: **986**, REJECTED: **15**, REQUIRES_REVISION (unresolved after 3 rounds, not served): **4**, PENDING: **0**.
* Verdict at first review — APPROVED: 852, REQUIRES_REVISION: 148, REJECTED: 5.
* Review records: 1190 (including re-reviews and consolidation decisions).
* Blind answers compared with the proposed key: 1180; disagreements: **0** (0 %).
* Issues by severity: minor: 397, major: 164, critical: 3.

## Most frequent critical/major issue areas

| Field | Count |
|---|---:|
| exclusive_with | 103 |
| duplication | 10 |
| stem | 9 |
| subsection | 9 |
| options | 5 |
| source_excerpt | 5 |
| scenario | 4 |
| concept_id | 3 |
| pdf_pages | 2 |
| right | 2 |
| left/right | 2 |
| duplicates | 1 |

## Per module

| Module | Ids | Approved | Rejected | Unresolved | Revised at least once |
|---|---:|---:|---:|---:|---:|
| Capítulo I | 80 | 73 | 7 | 0 | 12 |
| Capítulo II | 150 | 150 | 0 | 0 | 24 |
| Capítulo III | 125 | 125 | 0 | 0 | 18 |
| Capítulo IV | 125 | 123 | 1 | 1 | 13 |
| Capítulo V | 75 | 73 | 1 | 1 | 5 |
| Capítulo VI | 100 | 94 | 6 | 0 | 35 |
| Capítulo VII | 125 | 124 | 0 | 1 | 15 |
| Capítulo VIII | 150 | 150 | 0 | 0 | 31 |
| Complementario | 75 | 74 | 0 | 1 | 2 |

Full per-question records (independent answer, issues, reviewer, date) are in the private repository (`bank/qa_records.json`)
and in the database table `aml.question_validation_records` (Administración → Exportar informe QA).
