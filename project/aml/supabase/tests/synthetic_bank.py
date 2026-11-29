"""Synthetic, clearly-labelled TEST bank built on the real knowledge map. Used only by the local test suite."""
import json, sys, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
sys.path.insert(0, os.path.join(ROOT, "project/aml/tools"))
os.chdir(ROOT)
from build_import import build

TARGET = {"CH1":75,"CH2":150,"CH3":125,"CH4":125,"CH5":75,"CH6":100,"CH7":125,"CH8":150,"COMP":75}
ORDER = ["CH1","CH2","CH3","CH4","CH5","CH6","CH7","CH8","COMP"]
TIME = {"truefalse":25,"single":40,"multi":60,"matching":75,"ordering":75}

def make():
    km = json.load(open("project/aml/LEGAL_KNOWLEDGE_MAP.json"))["concepts"]
    qs = []
    for ch in ORDER:
        cs = [c for c in km if c["chapter_id"] == ch and c["question_suitability"] != "low"]
        for i in range(TARGET[ch]):
            c = cs[i % len(cs)]
            t = ["single","single","multi","truefalse","single","matching","single","ordering"][i % 8]
            diff = [1,2,3,3,4,5,2,3,4,1][i % 10]
            kind = "practice" if i % 2 else "theory"
            qid = f"Q-{ch}-{i+1:04d}"
            q = {"id": qid, "version": 1, "source_version": "BOE-A-2010-6737@2026-11-25", "chapter_id": ch, "section_id": c.get("section_id"),
                 "article": c["article"], "subsection": c.get("subsection"), "pdf_pages": c["pdf_pages"], "concept_id": c["concept_id"],
                 "extra_concept_ids": [], "family_id": f"F-{c['concept_id']}-{i // len(cs)}", "type": t, "kind": kind, "difficulty": diff,
                 "cross_chapter": False, "required_chapters": [ch], "time_category": "x", "time_limit_s": TIME[t] + (30 if kind == "practice" else 0),
                 "scenario": ("[TEST] Caso sintético " + qid) if kind == "practice" else None, "stem": f"[TEST] Pregunta sintética {qid}",
                 "explanation": f"[TEST] Explicación sintética de {qid} (artículo {c['article']}).", "option_explanations": {},
                 "source_excerpt": c["source_text"][:80], "qa_status": "APPROVED", "qa_date": "2026-11-29", "qa_reviewer": "test-fixture"}
            # in the synthetic bank family = concept + cycle, so retries can find alternative questions per concept
            if t in ("single","multi"):
                q["options"] = [{"id": x, "text": f"Opción {x}"} for x in "abcd"]
                q["correct"] = [["a","b","c","d"][i % 4]] if t == "single" else [["a","c"],["b","d"],["a","b","d"]][i % 3]
            elif t == "truefalse":
                q["options"] = [{"id":"v","text":"Verdadero"},{"id":"f","text":"Falso"}]; q["correct"] = ["v" if i % 2 else "f"]
            elif t == "matching":
                q["left"] = [{"id": f"l{k}", "text": f"Izq {k}"} for k in range(1,4)]
                q["right"] = [{"id": f"r{k}", "text": f"Der {k}"} for k in range(1,5)]
                q["correct"] = {"pairs": {"l1":"r2","l2":"r3","l3":"r1"}}
            else:
                q["items"] = [{"id": f"i{k}", "text": f"Paso {k}"} for k in range(1,5)]
                q["correct"] = {"order": ["i3","i1","i4","i2"]}
            qs.append(q)
    # a few that must NEVER be served
    for st, k in (("PENDING", 1), ("REJECTED", 2), ("REQUIRES_REVISION", 3)):
        x = dict(qs[k]); x["id"] = f"Q-CH1-90{k:02d}"; x["qa_status"] = st; x["family_id"] = f"F-NEVER-{k}"; qs.append(x)
    return qs

def payload():
    qs = make()
    p = build(qs, [], include_pending=True)
    for row in p["questions"]:
        row["family_id"] = row["family_id"]
    return p

if __name__ == "__main__":
    p = payload(); print(len(p["questions"]))
