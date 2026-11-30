# Question schema (v1)

Questions are authored as JSON arrays. Files that contain answers live ONLY in the private
question-bank store (`project/aml/private/bank/` locally, pushed to the private repo
`diegomini01-glitch/aml-question-bank`). They are never committed to the public site repo
and never served as static files.

```jsonc
{
  "id": "Q-CH2-0001",              // permanent. Pattern Q-<chapter>-<4 digits>. Never reused.
  "version": 1,                     // bump on any material change (stem, options, answer, explanation)
  "source_version": "BOE-A-2010-6737@2026-11-25",
  "chapter_id": "CH2",              // CH1..CH8 | COMP
  "section_id": "CH2-S1",           // or null
  "article": "4",                   // as in the knowledge map: "4", "4 bis", "DA3", "PREAMBULO"
  "subsection": "2.a",
  "pdf_pages": [11],
  "topic_id": "CH2-TITULAR-REAL",   // primary topic (from knowledge map topic_id)
  "extra_topic_ids": [],
  "concept_id": "C02-A04-03",       // primary concept (must exist in LEGAL_KNOWLEDGE_MAP.json)
  "extra_concept_ids": [],
  "family_id": "F-C02-A04-03",      // questions testing the same underlying concept share it
  "type": "single",                 // single | multi | truefalse | matching | ordering
  "kind": "practice",               // theory | practice
  "difficulty": 3,                  // 1..5 (see REQUIREMENTS.md R-DIFF)
  "cross_chapter": false,
  "required_chapters": ["CH1","CH2"],   // every chapter whose knowledge is needed. Never a later one.
  "time_category": "practice_simple",   // see table below
  "time_limit_s": 90,
  "scenario": "Texto del caso (solo si kind = practice; null en otro caso)",
  "stem": "Pregunta",
  // single / multi: 3-5 options (normally 4); truefalse: options v/f fixed
  "options": [{"id":"a","text":"..."},{"id":"b","text":"..."}],
  // single: ["b"]  multi: ["a","c"]  truefalse: ["v"] or ["f"]
  // matching: {"pairs": {"l1":"r2","l2":"r1",...}}  with "left":[{id,text}], "right":[{id,text}] instead of options
  // ordering: {"order": ["i3","i1","i2"]}   with "items":[{id,text}] instead of options
  "correct": ["b"],
  "explanation": "Por qué la respuesta correcta lo es, citando el artículo.",
  "option_explanations": {"a":"Por qué es incorrecta...","c":"..."},
  "source_excerpt": "Texto literal del PDF (verificable por grep en project/aml/source/pages).",
  "exclusive_with": [],             // ids of questions whose text gives away this one's answer (or vice versa): never in the same exam
  "qa_status": "PENDING",           // PENDING | APPROVED | REQUIRES_REVISION | REJECTED  (designer always writes PENDING)
  "qa_date": null, "qa_reviewer": null,
  "created_at": "2026-11-29", "updated_at": "2026-11-29"
}
```

## Time categories (REQUIREMENTS R-TIME-1)
| time_category | default s | use for |
|---|---:|---|
| truefalse | 25 | true/false |
| theory_simple | 40 | short single-answer theory, levels 1–2 |
| theory_complex | 60 | single-answer theory, level 3+ or long options |
| multi | 60 | multiple-answer selection (theory) |
| match_order | 75 | matching / ordering |
| practice_simple | 90 | short scenario, levels 2–3 |
| practice_complex | 120 | long scenario or level 4 |
| cross_chapter | 150 | level 5 / cross-chapter scenario |
A question may deviate by ±30 s from its default with a justification in `time_note`.

## Matching specifics
3–5 pairs. The right column may contain one extra distractor. Grading in exam mode requires every pair correct.

## Ordering specifics
Only for sequences the PDF makes unambiguous. 3–5 items.

## Pending amendments
Art. 46 bis (new), art. 48 bis.6 (deleted) and art. 51.1.g (re-worded) change on 25-01-2027
(RDL 44/2026, DF 14.1). Questions touching the suspension of transactions by the Servicio Ejecutivo
must either (a) test only content identical in both versions without depending on the article
number, or (b) state the date explicitly in the stem ("Según la redacción que entra en vigor el
25 de enero de 2027..."). Never assert that 46 bis is currently in force.
