"""Static check for Supabase's `safeupdate` rule in our database functions.

Supabase loads the `safeupdate` extension for every connection made through its REST API (PostgREST). Inside those
sessions any UPDATE or DELETE whose top-level statement has no WHERE clause fails with
"UPDATE requires a WHERE clause" (SQLSTATE 21000 -> HTTP 400), even inside SECURITY DEFINER functions.
Local tests and the Management API do not load it, which is how a production-only failure slipped through (2026-12-01:
every exam start failed for real users). This checker applies the same rule to the latest definition of every function
in the migrations. `INSERT ... ON CONFLICT ... DO UPDATE` is not affected and is ignored; `WHERE true` is accepted.

  python3 -I project/aml/tools/check_safeupdate.py      # exit 1 and list offenders if any
"""
import glob, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MIG = os.path.join(ROOT, "supabase", "migrations")

FUNC = re.compile(r"create\s+or\s+replace\s+function\s+([\w.]+)\s*\((.*?)\bas\s+(\$\w*\$)(.*?)\3", re.S | re.I)


def strip_comments_and_strings(sql):
    out, i, n = [], 0, len(sql)
    while i < n:
        if sql.startswith("--", i):
            j = sql.find("\n", i); i = n if j < 0 else j
        elif sql.startswith("/*", i):
            j = sql.find("*/", i + 2); i = n if j < 0 else j + 2
        elif sql[i] == "'":
            j = i + 1
            while j < n:
                if sql[j] == "'" and j + 1 < n and sql[j + 1] == "'": j += 2; continue
                if sql[j] == "'": break
                j += 1
            out.append("''"); i = j + 1
        else:
            out.append(sql[i]); i += 1
    return "".join(out)


def statements(body):
    """Split a function body into statements at top-level semicolons."""
    cur, depth = [], 0
    for ch in body:
        if ch == "(": depth += 1
        elif ch == ")": depth -= 1
        if ch == ";" and depth == 0:
            yield "".join(cur); cur = []
        else:
            cur.append(ch)
    if "".join(cur).strip(): yield "".join(cur)


def top_level_where(stmt):
    depth = 0
    for m in re.finditer(r"\(|\)|\bwhere\b", stmt, re.I):
        t = m.group(0)
        if t == "(": depth += 1
        elif t == ")": depth -= 1
        elif depth == 0: return True
    return False


def body_offenders(body):
    """UPDATE/DELETE statements in one function body that have no top-level WHERE."""
    bad = []
    for st in statements(strip_comments_and_strings(body)):
        s = " ".join(st.split())
        for m in re.finditer(r"(?:^|\bthen\b|\belse\b|\bloop\b|\bbegin\b|\)\s*)\s*(update\s+(?!set\b)[\w.]+(?:\s+(?:as\s+)?\w+)?\s+set\b.*|delete\s+from\s+[\w.]+.*)$", s, re.I):
            if re.search(r"\bon\s+conflict\b", s[:m.start(1)], re.I): continue
            if not top_level_where(m.group(1)): bad.append(m.group(1)[:140])
    return bad


def offenders():
    latest = {}
    for f in sorted(glob.glob(os.path.join(MIG, "0*.sql"))):
        for m in FUNC.finditer(open(f).read()):
            latest[m.group(1).lower()] = (os.path.basename(f), m.group(4))
    bad = [(name, f, d) for name, (f, body) in sorted(latest.items()) for d in body_offenders(body)]
    return bad, len(latest)


if __name__ == "__main__":
    bad, n = offenders()
    for name, f, s in bad: print(f"{name} ({f}): {s}")
    print(f"{n} functions checked; {len(bad)} UPDATE/DELETE without a top-level WHERE")
    sys.exit(1 if bad else 0)
