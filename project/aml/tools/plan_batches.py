"""Deterministic batch plan for question generation (writes project/aml/private/batch_plan.json)."""
import json, math
m = json.load(open("project/aml/LEGAL_KNOWLEDGE_MAP.json"))["concepts"]
TARGET = {"CH1":75,"CH2":150,"CH3":125,"CH4":125,"CH5":75,"CH6":100,"CH7":125,"CH8":150,"COMP":75}
STAGE = {"CH1":"I-II","CH2":"I-II","CH3":"III-V","CH4":"III-V","CH5":"III-V","CH6":"VI-VIII","CH7":"VI-VIII","CH8":"VI-VIII","COMP":"COMP"}
# bank supply targets (fractions): easy (L1-2), medium (L3), advanced (L4-5), practical share
MIX = {"I-II":(0.45,0.40,0.15,0.35),"III-V":(0.25,0.45,0.30,0.50),"VI-VIII":(0.15,0.40,0.45,0.65),"COMP":(0.20,0.40,0.40,0.45)}
ORDER = ["CH1","CH2","CH3","CH4","CH5","CH6","CH7","CH8","COMP"]
BATCH = 25
plan = []
for ch in ORDER:
    cs = [c for c in m if c["chapter_id"] == ch]
    w = [(0.3 if c["question_suitability"] == "low" else c["importance"]) for c in cs]
    tot = sum(w); n = TARGET[ch]
    alloc = [max(1 if c["question_suitability"] != "low" else 0, round(n * wi / tot)) for c, wi in zip(cs, w)]
    # fix rounding drift deterministically on most important concepts
    i = 0
    idx = sorted(range(len(cs)), key=lambda k: (-w[k], k))
    while sum(alloc) != n:
        k = idx[i % len(idx)]
        if sum(alloc) < n: alloc[k] += 1
        elif alloc[k] > 1: alloc[k] -= 1
        i += 1
        if i > 20 * len(idx):  # minimum of 1 per concept exceeds target: drop lowest-weight singletons
            for k in reversed(idx):
                if sum(alloc) <= n: break
                if alloc[k] == 1: alloc[k] = 0
            i = 0
    nb = math.ceil(n / BATCH)
    per = [n // nb + (1 if j < n % nb else 0) for j in range(nb)]
    batches, cur, cnt, j = [], [], 0, 0
    orphans = [c["concept_id"] for c, a in zip(cs, alloc) if a == 0 and c["question_suitability"] != "low"]
    for c, a in zip(cs, alloc):
        if a == 0:
            if c["concept_id"] in orphans and cur: cur[-1].setdefault("also_cover_as_extra_concept", []).append(c["concept_id"])
            continue
        cur.append({"concept_id": c["concept_id"], "article": c["article"], "questions": a}); cnt += a
        if cnt >= per[j] and j < nb - 1:
            batches.append((cur, cnt)); cur, cnt = [], 0; j += 1
    batches.append((cur, cnt))
    e, md, adv, pr = MIX[STAGE[ch]]
    prev = ORDER[:ORDER.index(ch)] if ch != "COMP" else ORDER[:8]
    for b, (concepts, count) in enumerate(batches, 1):
        q = count
        diff = {"easy_L1_L2": round(q*e), "medium_L3": round(q*md)}
        diff["advanced_L4_L5"] = q - diff["easy_L1_L2"] - diff["medium_L3"]
        practical = round(q*pr)
        plan.append({"batch_id": f"{ch}-B{b:02d}", "chapter_id": ch, "count": q,
                     "id_start": (b-1)*100 + 1, "replacement_id_start": 5000 + (b-1)*100 + 1,
                     "concepts": concepts, "difficulty_targets": diff, "practical_target": practical,
                     "type_targets": {"single": round(q*0.44), "multi": round(q*0.16), "truefalse": round(q*0.14),
                                      "matching": round(q*0.12), "ordering_max": 1},
                     "previous_chapters_allowed": prev, "advanced_cross_chapter_allowed": ch not in ("CH1",)})
json.dump(plan, open("project/aml/private/batch_plan.json", "w"), ensure_ascii=False, indent=1)
for p in plan: print(p["batch_id"], p["count"], len(p["concepts"]), p["difficulty_targets"], "prac", p["practical_target"])
print("total", sum(p["count"] for p in plan), "batches", len(plan))
