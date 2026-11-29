"""Builds blanqueo/assets/pdf-index.json: page where each chapter / article / disposición starts (public law, no answers)."""
import re, glob, json
pages = {int(re.search(r"p(\d+)", f).group(1)): open(f).read() for f in glob.glob("project/aml/source/pages/p*.txt")}
arts, chapters, seen = [], [], set()
for p in sorted(pages):
    if p < 6: continue
    lines = pages[p].splitlines()
    for li, line in enumerate(lines):
        t = line.strip()
        # headings that wrap: join the following line while the title has not ended with a period
        if re.match(r"^(Artículo \d|Disposición )", t) and not t.endswith(".") and li + 1 < len(lines):
            t = t + " " + lines[li + 1].strip()
        t = re.sub(r"\s+", " ", t)
        m = re.match(r"^Artículo (\d+(?: bis| ter)?)\.\s*(.*)$", t)
        if m and m.group(1) not in seen:
            seen.add(m.group(1)); arts.append({"id": m.group(1), "label": f"Art. {m.group(1)}. {m.group(2)}".strip(), "page": p})
        m = re.match(r"^Disposición (adicional|transitoria|final) (\w+)\.\s*(.*)$", t)
        if m:
            key = f"D{m.group(1)[0].upper()}-{m.group(2)}"
            if key not in seen:
                seen.add(key); arts.append({"id": key, "label": f"Disposición {m.group(1)} {m.group(2)}. {m.group(3)}".strip(), "page": p})
        if t == "Disposición derogatoria." or t.startswith("Disposición derogatoria"):
            if "DDER" not in seen: seen.add("DDER"); arts.append({"id": "DDER", "label": "Disposición derogatoria", "page": p})
        m = re.match(r"^CAPÍTULO ([IVX]+)$", t)
        if m and m.group(1) not in [c["roman"] for c in chapters]:
            chapters.append({"roman": m.group(1), "page": p})
titles = {"I":"Disposiciones generales","II":"De la diligencia debida","III":"De las obligaciones de información","IV":"Del control interno",
          "V":"De los medios de pago","VI":"Otras disposiciones","VII":"De la organización institucional","VIII":"Del régimen sancionador"}
ids = {"I":"CH1","II":"CH2","III":"CH3","IV":"CH4","V":"CH5","VI":"CH6","VII":"CH7","VIII":"CH8"}
nav = [{"id": "INDICE", "label": "Índice", "page": 1}, {"id": "PREAMBULO", "label": "Preámbulo", "page": 6}]
nav += [{"id": ids[c["roman"]], "label": f"Capítulo {c['roman']}. {titles[c['roman']]}", "page": c["page"]} for c in chapters]
first_da = next(a["page"] for a in arts if a["id"].startswith("DA-"))
nav.append({"id": "COMP", "label": "Disposiciones adicionales, transitorias, derogatoria y finales", "page": first_da})
json.dump({"source": "BOE-A-2010-6737 · texto consolidado actualizado a 25 de noviembre de 2026", "pages": 64,
           "chapters": nav, "articles": arts}, open("blanqueo/assets/pdf-index.json", "w"), ensure_ascii=False, indent=1)
print(len(nav), "chapters;", len(arts), "articles/disposiciones")
print([ (a["id"],a["page"]) for a in arts][:8], [(c["id"],c["page"]) for c in nav])
