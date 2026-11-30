"""Mechanical verification of the legal knowledge map against the per-page PDF text."""
import json, re, glob, sys, collections, unicodedata
ROOT = "project/aml"
def norm(s):
    s = unicodedata.normalize("NFC", s)
    s = re.sub(r"-\s*\n\s*", "", s)  # hyphenation across lines
    s = re.sub(r"[\s ]+", " ", s)
    s = s.replace("“", '"').replace("”", '"').replace("«", '"').replace("»", '"').replace("’", "'")
    return s.strip().lower()
FURNITURE = re.compile(r"^\s*(BOLETÍN OFICIAL DEL ESTADO|LEGISLACIÓN CONSOLIDADA|Página \d+)\s*$", re.M)
pages = {int(re.search(r"p(\d+)", f).group(1)): FURNITURE.sub("", open(f).read()) for f in glob.glob(f"{ROOT}/source/pages/p*.txt")}
npages = {k: norm(v) for k, v in pages.items()}
_raw = "\n".join(pages[k] for k in sorted(pages))
full = norm(_raw) + " ||| " + norm(re.sub(r"-\s*\n\s*", "-", _raw))
concepts = []
if "--write" in sys.argv:   # rebuild from the raw research parts
    for f in sorted(glob.glob(f"{ROOT}/map/part-*.json")):
        concepts += json.load(open(f))
else:                       # verify the canonical merged map
    concepts = json.load(open(f"{ROOT}/LEGAL_KNOWLEDGE_MAP.json"))["concepts"]
ids = collections.Counter(c["concept_id"] for c in concepts)
dups = [k for k, v in ids.items() if v > 1]
bad_excerpt, wrong_page = [], []
for c in concepts:
    ex = norm(c.get("source_text", "")).strip('."… ')
    parts = [p.strip() for p in re.split(r"\.\.\.|…|\[\.\.\.\]", ex) if len(p.strip()) > 15]
    for p in parts or [ex]:
        if p not in full and norm(c["source_text"]).replace("-", "") not in full.replace("-", ""):
            bad_excerpt.append(c["concept_id"]); break
        hit = any(p[:60] in npages.get(pg, "") or p[-60:] in npages.get(pg, "") for pg in c["pdf_pages"])
        if not hit:
            wrong_page.append((c["concept_id"], c["pdf_pages"])); break
# article coverage from the body headings
body = "\n".join(pages[k] for k in sorted(pages) if k >= 6)
arts = set(re.findall(r"^Artículo (\d+(?: bis| ter)?)\.", body, re.M))
covered = set(c["article"] for c in concepts)
missing_art = sorted(arts - covered, key=lambda a: (int(a.split()[0]), a))
print("concepts", len(concepts), "duplicate ids", dups)
print("articles in PDF", len(arts), "missing", missing_art)
print("COMP articles", sorted(set(c["article"] for c in concepts if c["chapter_id"] == "COMP")))
print("excerpts not found verbatim", len(bad_excerpt), bad_excerpt[:40])
print("excerpt not on cited page", len(wrong_page), wrong_page[:40])
if "--write" in sys.argv:
    order = {"COMP": 9}
    json.dump({"source": {"title": "Ley 10/2010, de 28 de abril, de prevención del blanqueo de capitales y de la financiación del terrorismo",
               "reference": "BOE-A-2010-6737", "version": "Texto consolidado actualizado a 25 de noviembre de 2026",
               "file": "blanqueo/assets/Blanqueado.pdf", "sha256": open(f"{ROOT}/source/SHA256").read().split()[0], "pages": 64},
               "concepts": concepts}, open(f"{ROOT}/LEGAL_KNOWLEDGE_MAP.json", "w"), ensure_ascii=False, indent=1)
    print("written")
