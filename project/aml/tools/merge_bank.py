"""Merge drafts + QA records (+ chapter consolidation) into the private bank.

  python3 -I project/aml/tools/merge_bank.py                 -> writes private/bank/questions.json + qa_records.json, prints stats
  python3 -I project/aml/tools/merge_bank.py --chapter CH2 --print   -> prints the chapter's current APPROVED working set (compact)

Rules: latest version of each id wins; its status is the status of the latest QA record for THAT version
(no record -> PENDING). Consolidation may add exclusions (symmetric) and retire questions (-> REJECTED).
"""
import json, glob, os, re, sys, collections
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BANK = os.path.join(ROOT, "private", "bank")

def batch_of(path):
    return re.match(r"((?:CH\d|COMP)-B\d+)", os.path.basename(path)).group(1)

def load():
    qs = {}
    for f in sorted(glob.glob(f"{BANK}/drafts/*.json"), key=lambda p: (batch_of(p), int((re.search(r"\.v(\d+)\.json$", p) or [0, 1])[1]))):
        for q in json.load(open(f)):
            q["_file"] = os.path.relpath(f, ROOT)
            if q["id"] not in qs or q["version"] >= qs[q["id"]]["version"]:
                qs[q["id"]] = q
    recs = []
    for f in sorted(glob.glob(f"{BANK}/qa/*.r*.json")):
        if f.endswith(".answers.json"): continue
        rnd = int(re.search(r"\.r(\d+)\.json$", f).group(1))
        for r in json.load(open(f)):
            r = dict(r); r["review_round"] = rnd; r["_file"] = os.path.relpath(f, ROOT); recs.append(r)
    cons = {}
    for f in glob.glob(f"{BANK}/qa/*.consolidation.json"):
        cons[os.path.basename(f).split(".")[0]] = json.load(open(f))
    return qs, recs, cons

def merge():
    qs, recs, cons = load()
    latest = {}
    for r in sorted(recs, key=lambda r: (r["review_round"], r["_file"])):
        latest[(r["question_id"], int(r["version"]))] = r
    for q in qs.values():
        r = latest.get((q["id"], q["version"]))
        q["qa_status"] = r["status"] if r else "PENDING"
        q["qa_date"] = r.get("reviewed_at") if r else None
        q["qa_reviewer"] = r.get("reviewer", "legal-qa-agent") if r else None
        q.setdefault("exclusive_with", [])
    extra_recs = []
    for ch, c in cons.items():
        for a, b in c.get("exclusions", []):
            if a in qs and b in qs and a != b:
                if b not in qs[a]["exclusive_with"]: qs[a]["exclusive_with"].append(b)
                if a not in qs[b]["exclusive_with"]: qs[b]["exclusive_with"].append(a)
        for x in c.get("retire", []):
            q = qs.get(x["id"])
            if q and q["qa_status"] == "APPROVED":
                q["qa_status"] = "REJECTED"
                extra_recs.append({"question_id": q["id"], "version": q["version"], "review_round": 99, "status": "REJECTED",
                                   "independent_answer": None, "matches_proposed": None,
                                   "issues": [{"severity": "major", "field": "duplication", "detail": "Retirada en la consolidación del capítulo: " + x.get("reason", "")}],
                                   "reviewer": "legal-qa-agent (consolidación)", "reviewed_at": c.get("reviewed_at", "2026-11-29")})
    # exclusions pointing at non-approved questions are harmless but noisy: keep only existing ids
    for q in qs.values():
        q["exclusive_with"] = sorted(x for x in set(q["exclusive_with"]) if x in qs and x != q["id"])
    return qs, recs + extra_recs

def main():
    qs, recs = merge()
    if "--print" in sys.argv:
        ch = sys.argv[sys.argv.index("--chapter") + 1]
        for q in sorted(qs.values(), key=lambda q: q["id"]):
            if q["chapter_id"] == ch and q["qa_status"] == "APPROVED":
                body = {k: q.get(k) for k in ("id", "version", "concept_id", "article", "subsection", "type", "kind", "difficulty", "scenario", "stem", "options", "left", "right", "items", "correct", "exclusive_with") if q.get(k) is not None}
                print(json.dumps(body, ensure_ascii=False))
        return
    clean = [{k: v for k, v in q.items() if not k.startswith("_")} for q in sorted(qs.values(), key=lambda q: q["id"])]
    for r in recs: r.pop("_file", None)
    json.dump(clean, open(f"{BANK}/questions.json", "w"), ensure_ascii=False, indent=1)
    json.dump([{k: r.get(k) for k in ("question_id", "version", "review_round", "status", "independent_answer", "matches_proposed", "issues", "reviewer", "reviewed_at")} for r in recs],
              open(f"{BANK}/qa_records.json", "w"), ensure_ascii=False, indent=1)
    st = collections.Counter((q["chapter_id"], q["qa_status"]) for q in clean)
    chs = sorted({q["chapter_id"] for q in clean}, key=lambda c: (c == "COMP", c))
    for ch in chs:
        print(ch, {s: st[(ch, s)] for s in ("APPROVED", "REQUIRES_REVISION", "REJECTED", "PENDING") if st[(ch, s)]})
    print("total", len(clean), "approved", sum(1 for q in clean if q["qa_status"] == "APPROVED"), "records", len(recs))

if __name__ == "__main__":
    main()
