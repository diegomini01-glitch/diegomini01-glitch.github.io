"""Normalise topic granularity in LEGAL_KNOWLEDGE_MAP.json so every chapter reports mastery at a comparable,
student-meaningful level (≈ article). The original fine-grained topic is preserved as `subtopic`."""
import json, re
P = "project/aml/LEGAL_KNOWLEDGE_MAP.json"
km = json.load(open(P)); ix = json.load(open("blanqueo/assets/pdf-index.json"))
titles = {a["id"]: re.sub(r"\.$", "", a["label"]) for a in ix["articles"]}
def art_key(a):
    m = re.match(r"^(DA|DT|DF)(\d+)$", a)
    if m:
        names = {1:"primera",2:"segunda",3:"tercera",4:"cuarta",5:"quinta",6:"sexta",7:"séptima",8:"octava"}
        return f"D{m.group(1)[1]}-{names[int(m.group(2))]}"
    return a
def label(a):
    if a == "PREAMBULO": return "Preámbulo"
    if a == "DDER": return "Disposición derogatoria"
    return titles.get(art_key(a), f"Art. {a}")
changed = 0
for c in km["concepts"]:
    if c["chapter_id"] not in ("CH1", "CH2", "CH8", "COMP"): continue
    c.setdefault("subtopic", c["topic_id"]); c.setdefault("subtopic_label", c.get("topic_label"))
    a = c["article"]
    if c["chapter_id"] == "CH1":
        ap = re.match(r"\d+", c.get("subsection") or "")
        ap = ap.group(0) if ap else "0"
        c["topic_id"] = f"art{a}_{ap}"
        c["topic_label"] = f"Art. 1.{ap} · {c.get('subtopic_label') or ''}".strip(" ·") if a == "1" else f"Art. 2.{ap} · {'Sujetos obligados' if ap == '1' else c.get('subtopic_label') or ''}"
    else:
        c["topic_id"] = "art_" + re.sub(r"\W+", "_", a.lower())
        c["topic_label"] = label(a)
    changed += 1
# CH1: one label per topic id (first concept wins) so labels are stable
first = {}
for c in km["concepts"]:
    if c["chapter_id"] == "CH1": first.setdefault(c["topic_id"], c["topic_label"])
for c in km["concepts"]:
    if c["chapter_id"] == "CH1": c["topic_label"] = first[c["topic_id"]]
json.dump(km, open(P, "w"), ensure_ascii=False, indent=1)
import collections
print("changed", changed, {ch: len({c['topic_id'] for c in km['concepts'] if c['chapter_id']==ch}) for ch in ["CH1","CH2","CH3","CH4","CH5","CH6","CH7","CH8","COMP"]})
print(sorted({c['topic_label'] for c in km['concepts'] if c['chapter_id'] in ('CH1',)})[:20])
print(sorted({c['topic_label'] for c in km['concepts'] if c['chapter_id'] in ('COMP',)})[:6])
