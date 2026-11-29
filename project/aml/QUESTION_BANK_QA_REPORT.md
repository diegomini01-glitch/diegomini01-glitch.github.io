# Question bank QA report

Every question version was reviewed by `legal-qa-agent`, which first answered it **blind** (`tools/blind.py`: the answer key is hidden until the reviewer's own answers are saved),
then checked references, verbatim excerpt, distractors, ambiguity, chapter placement, difficulty, timing and Spanish. Revised versions were reviewed again from scratch.
Chapter consolidation reviews then checked each chapter as a whole for near-duplicates and answer leakage.

## Totals

* Question ids created: **281**; reviewed: **231** (82 %).
* Final status — APPROVED: **206**, REJECTED: **7**, REQUIRES_REVISION (unresolved after 3 rounds, not served): **18**, PENDING: **50**.
* Verdict at first review — APPROVED: 196, REQUIRES_REVISION: 30, REJECTED: 5.
* Review records: 245 (including re-reviews and consolidation decisions).
* Blind answers compared with the proposed key: 243; disagreements: **0** (0 %).
* Issues by severity: minor: 123, major: 30, critical: 3.

## Most frequent critical/major issue areas

| Field | Count |
|---|---:|
| exclusive_with | 11 |
| stem | 7 |
| subsection | 5 |
| options | 2 |
| concept_id | 2 |
| duplication | 2 |
| duplicates | 1 |
| pdf_pages | 1 |
| scenario | 1 |
| explanation | 1 |

## Per module

| Module | Ids | Approved | Rejected | Unresolved | Revised at least once |
|---|---:|---:|---:|---:|---:|
| Capítulo I | 80 | 73 | 7 | 0 | 12 |
| Capítulo II | 25 | 22 | 0 | 3 | 0 |
| Capítulo III | 26 | 24 | 0 | 2 | 0 |
| Capítulo IV | 25 | 21 | 0 | 4 | 0 |
| Capítulo V | 25 | 24 | 0 | 1 | 0 |
| Capítulo VI | 25 | 20 | 0 | 5 | 0 |
| Capítulo VII | 25 | 22 | 0 | 3 | 0 |
| Capítulo VIII | 25 | 0 | 0 | 25 | 0 |
| Complementario | 25 | 0 | 0 | 25 | 0 |

Full per-question records (independent answer, issues, reviewer, date) are in the private repository (`bank/qa_records.json`)
and in the database table `aml.question_validation_records` (Administración → Exportar informe QA).
