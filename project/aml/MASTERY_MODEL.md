# Mastery and spaced-repetition model

Implementation: `aml._mastery_value` and `aml._record_answer` in `supabase/migrations/003_engine.sql`.
Unit tests: `supabase/tests/test_platform.py::test_mastery_formula`, `::test_spaced_repetition_intervals`.

## Evidence
Every answered question (exam answers when the exam is finalised or abandoned; practice answers immediately) updates
the student's row for the question's primary **concept** and the question history. Outcome is `correct`, `incorrect`
or `timeout` (timeouts count as incorrect for mastery). Response time is stored but **does not** affect mastery:
using the available time is never penalised.

## Formula (0–100; NULL = never evaluated)

```
mastery = 100 × ewma × (0.60 + 0.25·V + 0.15·D) × (0.70 + 0.30·R)

ewma ← ewma + 0.35 × (outcome − ewma)        outcome 1 = correct, 0 = incorrect/timeout; ewma starts at 0
V    = min(1, distinct questions answered correctly / 3)      variety: different formulations
D    = min(1, highest difficulty answered correctly / 4)      depth
R    = exp(−days since last correct answer / (2 × current review interval)), 0 if never correct   retention
```

Consequences (verified by tests): one correct answer gives < 40 (not mastery); five correct answers on three
different questions up to level 4 give ≥ 80; mastery decays slowly when a concept is not reviewed; a concept never
evaluated stays NULL and is shown as "Sin evaluar", distinct from a low score.
Thresholds: mastered ≥ 80, "needs review" < 60 (configurable in `mastery`).

Aggregates (section, article, topic, chapter) are the average over **evaluated** concepts, reported together with
"evaluated / total" so coverage and quality are not confused. Accuracy by difficulty, question type and theory vs
practice is computed from the stored answers.

## Spaced repetition
Ladder: 1, 3, 7, 14, 30 days (`sr_stage` 0–4; −1 = never correct).

* Correct answer to a **different** question than the last correct one → stage + 1 (max 4), next review = now + ladder[stage].
* Correct answer to the **same** question again → stage unchanged (memorising one item is not promotion).
* Incorrect or timeout → stage back to 0 and the concept is **due immediately** (prioritised).

Due concepts feed: previous-chapter selection in exams (+30), Repaso inteligente (+50), the dashboard list
"Repaso recomendado", and the chapter status "Pendiente de repaso". No notifications are needed.
