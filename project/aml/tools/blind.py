"""Blind review helper for legal-qa-agent.
  python3 -I blind.py show FILE.json            -> prints questions WITHOUT answers/explanations
  python3 -I blind.py reveal FILE.json ANSWERS.json -> requires ANSWERS.json (your independent answers:
        {"Q-..": {"answer": [...]|{...}, "reasoning": "...", "article": "..."}}) to exist and cover every question,
        then prints proposed answer + explanations and whether they match yours."""
import json, sys, os
mode, f = sys.argv[1], sys.argv[2]
qs = json.load(open(f))
def public(q):
    keep = ["id","version","chapter_id","type","kind","difficulty","required_chapters","time_limit_s","scenario","stem","options","left","right","items"]
    return {k: q[k] for k in keep if k in q}
if mode == "show":
    print(json.dumps([public(q) for q in qs], ensure_ascii=False, indent=1))
elif mode == "reveal":
    ans = json.load(open(sys.argv[3]))
    miss = [q["id"] for q in qs if q["id"] not in ans]
    if miss:
        print("REFUSED: independent answers missing for", miss); sys.exit(2)
    def canon(x):
        if isinstance(x, dict):
            x = x.get("pairs") or x.get("order") or x
            return json.dumps(x, sort_keys=True) if isinstance(x, dict) else json.dumps(x)
        return json.dumps(sorted(x))
    for q in qs:
        mine = ans[q["id"]]["answer"]
        same = canon(mine) == canon(q["correct"])
        print(json.dumps({"id": q["id"], "match": same, "yours": mine, "proposed": q["correct"],
            "article": q["article"], "subsection": q["subsection"], "pdf_pages": q["pdf_pages"], "concept_id": q["concept_id"],
            "explanation": q["explanation"], "option_explanations": q["option_explanations"], "source_excerpt": q["source_excerpt"],
            "time_category": q["time_category"], "time_limit_s": q["time_limit_s"]}, ensure_ascii=False))
