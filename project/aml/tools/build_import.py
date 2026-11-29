"""Build the admin import payload (JSON) from the knowledge map + question files + QA records.

Usage:
  python3 -I project/aml/tools/build_import.py --bank DIR --out FILE.json [--include-pending]

DIR must contain questions.json (array of questions, latest version of each, schema in QUESTION_SCHEMA.md,
with qa_status set from the independent review) and optionally qa_records.json.
The output contains answer keys: write it only inside project/aml/private/ or the private repo.
"""
import json, sys, argparse

def topic_key(chapter_id, topic_id):
    return f"{chapter_id}:{topic_id}"

def map_payload(km_path="project/aml/LEGAL_KNOWLEDGE_MAP.json"):
    km = json.load(open(km_path))["concepts"]
    topics = {}
    for c in km:
        topics.setdefault(topic_key(c["chapter_id"], c["topic_id"]), {"id": topic_key(c["chapter_id"], c["topic_id"]),
                          "chapter_id": c["chapter_id"], "label": c.get("topic_label") or c["topic_id"]})
    concepts = [{"id": c["concept_id"], "chapter_id": c["chapter_id"], "section_id": c.get("section_id"), "article": c["article"],
                 "subsection": c.get("subsection"), "topic_id": topic_key(c["chapter_id"], c["topic_id"]), "rule": c["rule"],
                 "pdf_pages": c["pdf_pages"], "importance": c["importance"], "related": c.get("related_concepts", [])} for c in km]
    return list(topics.values()), concepts, {c["concept_id"]: c for c in km}

def to_row(q, km_by_id):
    t = q["type"]
    if t in ("single", "multi", "truefalse"):
        content = {"options": q["options"]}
    elif t == "matching":
        content = {"left": q["left"], "right": q["right"]}
    else:
        content = {"items": q["items"]}
    concept = km_by_id[q["concept_id"]]
    return {
        "question_id": q["id"], "version": q["version"], "source_version": q["source_version"], "chapter_id": q["chapter_id"],
        "section_id": q.get("section_id"), "article": q["article"], "subsection": q.get("subsection"), "pdf_pages": q["pdf_pages"],
        "topic_id": topic_key(concept["chapter_id"], concept["topic_id"]),
        "extra_topic_ids": [topic_key(km_by_id[x]["chapter_id"], km_by_id[x]["topic_id"]) for x in q.get("extra_concept_ids", []) if x in km_by_id],
        "concept_id": q["concept_id"], "extra_concept_ids": q.get("extra_concept_ids", []), "family_id": q["family_id"],
        "qtype": t, "kind": q["kind"], "difficulty": q["difficulty"], "cross_chapter": q.get("cross_chapter", False),
        "required_chapters": q["required_chapters"], "time_category": q["time_category"], "time_limit_s": q["time_limit_s"],
        "scenario": q.get("scenario"), "stem": q["stem"], "content": content, "correct": q["correct"],
        "explanation": q["explanation"], "option_explanations": q.get("option_explanations", {}),
        "source_excerpt": q["source_excerpt"], "qa_status": q["qa_status"], "qa_date": q.get("qa_date"),
        "qa_reviewer": q.get("qa_reviewer"), "replaces": q.get("replaces"), "exclusive_with": q.get("exclusive_with", []),
        "created_at": q.get("created_at"), "updated_at": q.get("updated_at"),
    }

def build(questions, qa_records=(), include_pending=False):
    topics, concepts, km_by_id = map_payload()
    rows = [to_row(q, km_by_id) for q in questions if include_pending or q["qa_status"] in ("APPROVED", "REJECTED", "REQUIRES_REVISION")]
    return {"topics": topics, "concepts": concepts, "questions": rows, "validation_records": list(qa_records)}

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bank", required=True); ap.add_argument("--out", required=True); ap.add_argument("--include-pending", action="store_true")
    a = ap.parse_args()
    qs = json.load(open(f"{a.bank}/questions.json"))
    try: recs = json.load(open(f"{a.bank}/qa_records.json"))
    except FileNotFoundError: recs = []
    p = build(qs, recs, a.include_pending)
    json.dump(p, open(a.out, "w"), ensure_ascii=False)
    print(f"{len(p['questions'])} questions, {len(p['concepts'])} concepts, {len(p['topics'])} topics, {len(p['validation_records'])} QA records -> {a.out}")
