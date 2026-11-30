"""Writes project/aml/QUESTION_BANK_COVERAGE.md and project/aml/QUESTION_BANK_QA_REPORT.md from the private bank.
Only aggregate statistics and ids are written (no stems, options or answer keys), so both files can be public."""
import json, os, collections, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BANK = os.path.join(ROOT, "private", "bank")
ORDER = ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "COMP"]
TARGET = {"CH1": 75, "CH2": 150, "CH3": 125, "CH4": 125, "CH5": 75, "CH6": 100, "CH7": 125, "CH8": 150, "COMP": 75}
NAME = {"CH1": "Capítulo I", "CH2": "Capítulo II", "CH3": "Capítulo III", "CH4": "Capítulo IV", "CH5": "Capítulo V", "CH6": "Capítulo VI",
        "CH7": "Capítulo VII", "CH8": "Capítulo VIII", "COMP": "Complementario"}

qs = json.load(open(f"{BANK}/questions.json"))
recs = json.load(open(f"{BANK}/qa_records.json"))
km = json.load(open(os.path.join(ROOT, "LEGAL_KNOWLEDGE_MAP.json")))["concepts"]
appr = [q for q in qs if q["qa_status"] == "APPROVED"]

def pct(a, b): return f"{100 * a / b:.0f} %" if b else "—"

# ---------------------------------------------------------------- coverage
L = ["# Question bank coverage", "", f"Generated from the private bank. Approved questions: **{len(appr)}** (target ≈ 1,000).", ""]
L += ["## By module", "", "| Module | Target | Approved | Concepts covered (primary or extra) | Articles covered | L1–2 | L3 | L4–5 | Theory | Practice | Cross-chapter |", "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
uncovered = {}
for ch in ORDER:
    a = [q for q in appr if q["chapter_id"] == ch]
    cs = [c for c in km if c["chapter_id"] == ch]
    covered = {q["concept_id"] for q in a} | {x for q in a for x in q.get("extra_concept_ids", [])}
    arts = sorted({c["article"] for c in cs}); arts_cov = {q["article"] for q in a}
    uncovered[ch] = [c for c in cs if c["concept_id"] not in covered]
    d = collections.Counter("E" if q["difficulty"] <= 2 else "M" if q["difficulty"] == 3 else "A" for q in a)
    k = collections.Counter(q["kind"] for q in a)
    L.append(f"| {NAME[ch]} | {TARGET[ch]} | {len(a)} | {len(covered & {c['concept_id'] for c in cs})}/{len(cs)} | {len(arts_cov & set(arts))}/{len(arts)} | "
             f"{d['E']} | {d['M']} | {d['A']} | {k['theory']} | {k['practice']} | {sum(1 for q in a if q.get('cross_chapter'))} |")
tot = collections.Counter(q["type"] for q in appr)
L += ["", "## By question type", "", "| Type | Approved |", "|---|---:|"] + [f"| {t} | {n} |" for t, n in sorted(tot.items())]
dd = collections.Counter(q["difficulty"] for q in appr)
L += ["", "## By difficulty level", "", "| Level | Approved |", "|---|---:|"] + [f"| {l} | {dd[l]} |" for l in range(1, 6)]
L += ["", "## Articles / disposiciones without any approved question", ""]
for ch in ORDER:
    arts = sorted({c["article"] for c in km if c["chapter_id"] == ch}); cov = {q["article"] for q in appr if q["chapter_id"] == ch}
    missing = [a for a in arts if a not in cov]
    L.append(f"* {NAME[ch]}: {', '.join(missing) if missing else 'none'}")
L += ["", "## Concepts without a question (primary or extra)", "",
      "Concepts marked `low` suitability in the knowledge map (e.g. final provisions that only amend other laws) are expected here.", ""]
for ch in ORDER:
    if uncovered[ch]:
        L.append(f"* {NAME[ch]} ({len(uncovered[ch])}): " + ", ".join(f"{c['concept_id']} ({c['question_suitability']})" for c in uncovered[ch]))
_dec = os.path.join(ROOT, "COVERAGE_DECISIONS.json")
if os.path.exists(_dec):
    _d = json.load(open(_dec))
    _cov = set()
    for q in appr: _cov.add(q["concept_id"]); _cov.update(q.get("extra_concept_ids", []))
    _all = json.load(open(os.path.join(ROOT, "LEGAL_KNOWLEDGE_MAP.json")))["concepts"]
    L += ["", "## Concept coverage", "",
          f"Concepts in the legal knowledge map: **{len(_all)}**; covered by at least one approved question (primary or extra concept): "
          f"**{sum(c['concept_id'] in _cov for c in _all)}**.", "",
          f"The concepts left without questions were assessed independently ({_d['assessed_by']}):", "",
          "| Concept | Module | Provision | Decision | Reason |", "|---|---|---|---|---|"]
    for c in _d["concepts"]:
        prov = c["article"] + (f" ap. {c['subsection']}" if c.get("subsection") else "")
        L.append(f"| {c['concept_id']} | {c['chapter_id']} | {prov} | {c['decision']}{' — now covered' if c['concept_id'] in _cov else ''} | {c['reason'].replace('|', '/')} |")
open(os.path.join(ROOT, "QUESTION_BANK_COVERAGE.md"), "w").write("\n".join(L) + "\n")

# ---------------------------------------------------------------- QA report
by_q = collections.defaultdict(list)
for r in recs: by_q[r["question_id"]].append(r)
status = collections.Counter(q["qa_status"] for q in qs)
first_round = collections.Counter(min(rs, key=lambda r: (r["review_round"], r["version"]))["status"] for rs in by_q.values() if rs)
blind = [r for r in recs if r.get("matches_proposed") is not None]
mism = [r for r in blind if r["matches_proposed"] is False]
sev = collections.Counter(i.get("severity") for r in recs for i in (r.get("issues") or []))
fields = collections.Counter((i.get("field") or "?").split(".")[0].split(",")[0].strip() for r in recs for i in (r.get("issues") or []) if i.get("severity") in ("critical", "major"))
reviewed = {q["id"] for q in qs if by_q.get(q["id"])}
L = ["# Question bank QA report", "",
     "Every question version was reviewed by `legal-qa-agent`, which first answered it **blind** (`tools/blind.py`: the answer key is hidden until the reviewer's own answers are saved),",
     "then checked references, verbatim excerpt, distractors, ambiguity, chapter placement, difficulty, timing and Spanish. Revised versions were reviewed again from scratch.",
     "Chapter consolidation reviews then checked each chapter as a whole for near-duplicates and answer leakage.", "",
     "## Totals", "",
     f"* Question ids created: **{len(qs)}**; reviewed: **{len(reviewed)}** ({pct(len(reviewed), len(qs))}).",
     f"* Final status — APPROVED: **{status['APPROVED']}**, REJECTED: **{status['REJECTED']}**, REQUIRES_REVISION (unresolved after 3 rounds, not served): **{status['REQUIRES_REVISION']}**, PENDING: **{status['PENDING']}**.",
     f"* Verdict at first review — " + ", ".join(f"{k}: {v}" for k, v in first_round.items()) + ".",
     f"* Review records: {len(recs)} (including re-reviews and consolidation decisions).",
     f"* Blind answers compared with the proposed key: {len(blind)}; disagreements: **{len(mism)}** ({pct(len(mism), len(blind))}).",
     f"* Issues by severity: " + ", ".join(f"{k}: {v}" for k, v in sev.most_common()) + ".", "",
     "## Most frequent critical/major issue areas", "", "| Field | Count |", "|---|---:|"] + [f"| {k} | {v} |" for k, v in fields.most_common(12)]
L += ["", "## Per module", "", "| Module | Ids | Approved | Rejected | Unresolved | Revised at least once |", "|---|---:|---:|---:|---:|---:|"]
for ch in ORDER:
    c = [q for q in qs if q["chapter_id"] == ch]
    L.append(f"| {NAME[ch]} | {len(c)} | {sum(q['qa_status']=='APPROVED' for q in c)} | {sum(q['qa_status']=='REJECTED' for q in c)} | "
             f"{sum(q['qa_status'] in ('REQUIRES_REVISION','PENDING') for q in c)} | {sum(q['version'] > 1 for q in c)} |")
if mism:
    L += ["", "## Blind-answer disagreements (all resolved by rejection or revision + re-review)", ""]
    L += [f"* {r['question_id']} v{r['version']} round {r['review_round']} → {r['status']}" for r in mism]
L += ["", "Full per-question records (independent answer, issues, reviewer, date) are in the private repository (`bank/qa_records.json`)",
      "and in the database table `aml.question_validation_records` (Administración → Exportar informe QA)."]
import re as _re
_ABS = _re.compile(r"\b(solo|sólo|únicamente|exclusivamente|nunca|siempre|en ningún caso|en todo caso|todos|ninguno|ninguna|cualquier|sin excepción|sin excepciones|en cualquier caso)\b", _re.I)
_tf = [q for q in appr if q["type"] == "truefalse"]
_si = [q for q in appr if q["type"] == "single"]
_mu = [q for q in appr if q["type"] == "multi"]
def _longest(q):
    L = {o["id"]: len(o["text"]) for o in q["options"]}; k = q["correct"][0]
    return L[k] > max(v for i, v in L.items() if i != k)
def _abs_pick(q):
    c = [o for o in q["options"] if not _ABS.search(o["text"])] or q["options"]
    return max(c, key=lambda o: len(o["text"]))["id"] == q["correct"][0]
L += ["", "## Answer-pattern checks (approved questions)", "",
      "| Check | Result | Chance level |", "|---|---:|---:|",
      f"| True/false keys «Verdadero» / «Falso» | {sum(q['correct'] == ['v'] for q in _tf)} / {sum(q['correct'] == ['f'] for q in _tf)} | 50 / 50 |",
      f"| Single answer: correct option is uniquely the longest | {pct(sum(map(_longest, _si)), len(_si))} ({sum(map(_longest, _si))}/{len(_si)}) | 25 % |",
      f"| Single answer: \"skip absolute wording, pick the longest\" heuristic | {pct(sum(map(_abs_pick, _si)), len(_si))} ({sum(map(_abs_pick, _si))}/{len(_si)}) | 25 % |",
      f"| Multi answer: items whose key includes stored option id «a» | {sum('a' in q['correct'] for q in _mu)}/{len(_mu)} | — |",
      "", "Stored option ids are never sent to the browser: every attempt uses random per-question tokens and its own shuffled order "
      "(migration 015), so the stored-id pattern in the last row is not visible to the student."]
open(os.path.join(ROOT, "QUESTION_BANK_QA_REPORT.md"), "w").write("\n".join(L) + "\n")
print("written", len(appr), "approved")
