"""Mechanical validation of question files. Usage: python3 -I validate_questions.py FILE.json [--batch BATCH_ID]
Exit code 1 if any ERROR. Prints one line per problem."""
import json, re, sys, glob, collections, unicodedata, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
ORDER = ["CH1","CH2","CH3","CH4","CH5","CH6","CH7","CH8","COMP"]
TIME = {"truefalse":25,"theory_simple":40,"theory_complex":60,"multi":60,"match_order":75,"practice_simple":90,"practice_complex":120,"cross_chapter":150}
FURN = re.compile(r"^\s*(BOLETÍN OFICIAL DEL ESTADO|LEGISLACIÓN CONSOLIDADA|Página \d+)\s*$", re.M)
def norm(s):
    s = unicodedata.normalize("NFC", s)
    s = re.sub(r"[\s ]+", " ", s)
    for a, b in (("“",'"'),("”",'"'),("«",'"'),("»",'"'),("’","'")): s = s.replace(a, b)
    return s.strip().lower()
pages = {int(re.search(r"p(\d+)", f).group(1)): FURN.sub("", open(f).read()) for f in glob.glob(f"{ROOT}/source/pages/p*.txt")}
raw = "\n".join(pages[k] for k in sorted(pages))
FULL = norm(re.sub(r"-\s*\n\s*", "", raw)) + " ||| " + norm(re.sub(r"-\s*\n\s*", "-", raw))
concepts = {c["concept_id"]: c for c in json.load(open(f"{ROOT}/LEGAL_KNOWLEDGE_MAP.json"))["concepts"]}
REQ = ["id","version","source_version","chapter_id","section_id","article","subsection","pdf_pages","topic_id","extra_topic_ids",
       "concept_id","extra_concept_ids","family_id","type","kind","difficulty","cross_chapter","required_chapters","time_category",
       "time_limit_s","scenario","stem","correct","explanation","option_explanations","source_excerpt","qa_status"]
def check(q, errs, warns):
    qid = q.get("id", "?")
    E = lambda m: errs.append(f"ERROR {qid}: {m}")
    W = lambda m: warns.append(f"WARN  {qid}: {m}")
    for k in REQ:
        if k not in q: E(f"missing field {k}")
    if errs and errs[-1].startswith(f"ERROR {qid}: missing"): return
    if not re.fullmatch(r"Q-(CH[1-8]|COMP)-\d{4}", q["id"]) or not q["id"].startswith(f"Q-{q['chapter_id']}-"): E("bad id pattern")
    if q["chapter_id"] not in ORDER: E("bad chapter_id")
    if q["concept_id"] not in concepts: E(f"unknown concept {q['concept_id']}")
    else:
        c = concepts[q["concept_id"]]
        if c["chapter_id"] != q["chapter_id"]: E(f"concept belongs to {c['chapter_id']}")
        if c["article"] != q["article"]: W(f"article {q['article']} differs from concept article {c['article']}")
    for x in q["extra_concept_ids"]:
        if x not in concepts: E(f"unknown extra concept {x}")
    ci = ORDER.index(q["chapter_id"])
    for r in q["required_chapters"]:
        if r not in ORDER: E(f"bad required chapter {r}")
        elif ORDER.index(r) > ci: E(f"requires later chapter {r}")
    if q["chapter_id"] not in q["required_chapters"]: E("required_chapters must include own chapter")
    for x in q["extra_concept_ids"]:
        if x in concepts and concepts[x]["chapter_id"] not in q["required_chapters"]: E(f"extra concept {x} from chapter not in required_chapters")
    if q["type"] not in ("single","multi","truefalse","matching","ordering"): E("bad type")
    if q["kind"] not in ("theory","practice"): E("bad kind")
    if q["kind"] == "practice" and not (q.get("scenario") or "").strip(): E("practice without scenario")
    if not isinstance(q["difficulty"], int) or not 1 <= q["difficulty"] <= 5: E("bad difficulty")
    if q["time_category"] not in TIME: E("bad time_category")
    elif abs(q["time_limit_s"] - TIME[q["time_category"]]) > 30: E("time_limit_s deviates >30s from category default")
    elif q["time_limit_s"] != TIME[q["time_category"]] and not q.get("time_note"): W("time deviation without time_note")
    if q["qa_status"] != "PENDING" and "--qa" not in sys.argv: E("designer output must be PENDING")
    if q["source_version"] != "BOE-A-2010-6737@2026-11-25": E("bad source_version")
    for p in q["pdf_pages"]:
        if p not in pages: E(f"bad page {p}")
    ex = norm(q["source_excerpt"]).strip('."… ')
    parts = [p.strip() for p in re.split(r"\.\.\.|…|\[\.\.\.\]", ex) if len(p.strip()) > 12] or [ex]
    for p in parts:
        if p not in FULL and p.replace("-", "") not in FULL.replace("-", ""): E("source_excerpt not verbatim in PDF"); break
    t = q["type"]; cor = q["correct"]
    if t in ("single","multi","truefalse"):
        opts = q.get("options") or []
        ids = [o["id"] for o in opts]
        if len(set(ids)) != len(ids): E("duplicate option ids")
        if t == "truefalse":
            if sorted(ids) != ["f","v"]: E("truefalse options must be v/f")
            if not (isinstance(cor, list) and len(cor) == 1 and cor[0] in ("v","f")): E("truefalse correct")
        else:
            if not 3 <= len(opts) <= 5: E("need 3-5 options")
            if not isinstance(cor, list) or not cor or any(c not in ids for c in cor): E("correct not among options")
            elif t == "single" and len(cor) != 1: E("single needs exactly one correct")
            elif t == "multi" and len(cor) < 2: W("multi with a single correct option")
            if isinstance(cor, list) and cor and all(c in ids for c in cor):
                lens = {o["id"]: len(o["text"]) for o in opts}
                wrong = [lens[i] for i in ids if i not in cor]
                if t == "single" and wrong and lens[cor[0]] > 1.5 * max(wrong): W("correct option much longer than all distractors")
                missing = [i for i in ids if i not in cor and i not in q["option_explanations"]]
                if missing: E(f"no explanation for wrong options {missing}")
            joined = " ".join(o["text"].lower() for o in opts)
            if "todas las anteriores" in joined or "ninguna de las anteriores" in joined: W("uses todas/ninguna de las anteriores")
    elif t == "matching":
        L = [x["id"] for x in q.get("left", [])]; R = [x["id"] for x in q.get("right", [])]
        pairs = cor.get("pairs") if isinstance(cor, dict) else None
        if not 3 <= len(L) <= 5: E("matching needs 3-5 left items")
        if not pairs or sorted(pairs) != sorted(L) or any(v not in R for v in pairs.values()) or len(set(pairs.values())) != len(pairs): E("bad matching pairs")
    elif t == "ordering":
        I = [x["id"] for x in q.get("items", [])]
        order = cor.get("order") if isinstance(cor, dict) else None
        if not 3 <= len(I) <= 5 or not order or sorted(order) != sorted(I): E("bad ordering")
        if order == I: E("items listed already in correct order")
    for x in q.get("exclusive_with", []):
        if not re.fullmatch(r"Q-(CH[1-8]|COMP)-\d{4}", x) or x == q["id"]: E(f"bad exclusive_with id {x}")
    if len(q["explanation"]) < 40: E("explanation too short")
    if not re.search(r"art(í|i)culo|art\.|disposici|preámbulo", q["explanation"], re.I): W("explanation does not cite the article")
def main():
    f = sys.argv[1]
    qs = json.load(open(f))
    errs, warns = [], []
    for q in qs: check(q, errs, warns)
    ids = collections.Counter(q.get("id") for q in qs)
    for k, v in ids.items():
        if v > 1: errs.append(f"ERROR {k}: duplicate id in file")
    stems = collections.defaultdict(list)
    for q in qs: stems[norm(q.get("stem",""))[:120] + norm(q.get("scenario") or "")[:80]].append(q.get("id"))
    for k, v in stems.items():
        if len(v) > 1: warns.append(f"WARN  {v}: identical stem/scenario start")
    singles = [q for q in qs if q.get("type") == "single" and isinstance(q.get("correct"), list) and q["correct"]]
    if len(singles) >= 8:
        pos = collections.Counter([o["id"] for o in q["options"]].index(q["correct"][0]) for q in singles)
        if max(pos.values()) > 0.45 * len(singles): warns.append(f"WARN  batch: correct-answer position skewed {dict(pos)}")
    summ = collections.Counter((q.get("type"), q.get("kind")) for q in qs)
    diff = collections.Counter(q.get("difficulty") for q in qs)
    for l in errs + warns: print(l)
    print(f"SUMMARY {f}: {len(qs)} questions, {len(errs)} errors, {len(warns)} warnings; types/kinds {dict(summ)}; difficulty {dict(sorted(diff.items()))}")
    sys.exit(1 if errs else 0)
main()
