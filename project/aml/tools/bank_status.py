"""Recoverable progress of question generation, computed ONLY from committed files (no session state).

  python3 -I project/aml/tools/bank_status.py          -> table per batch + list of batches still to do
  python3 -I project/aml/tools/bank_status.py --todo   -> just the batch ids that still need work (one per line)

Batch states:
  done          base draft exists, last QA round has no REQUIRES_REVISION/REJECTED left (or 3 rounds reached)
  needs-qa      a draft/revision file exists without its QA record (resume at the QA step for that file)
  needs-revise  last QA round asked for revisions and fewer than 3 rounds were run (resume at the revise step)
  not-started   no draft file
Chapters are "consolidated" when private/bank/qa/<CH>.consolidation.json exists.
"""
import glob, json, os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BANK = os.path.join(ROOT, "private", "bank")
plan = json.load(open(os.path.join(ROOT, "private", "batch_plan.json")))
rows, todo = [], []
for b in plan:
    bid = b["batch_id"]
    drafts = sorted(glob.glob(f"{BANK}/drafts/{bid}.json") + glob.glob(f"{BANK}/drafts/{bid}.v*.json"),
                    key=lambda p: int((re.search(r"\.v(\d+)\.json$", p) or [0, 1])[1]))
    qas = sorted(glob.glob(f"{BANK}/qa/{bid}.r[0-9].json"), key=lambda p: int(re.search(r"\.r(\d+)\.json$", p).group(1)))
    if not drafts:
        state, detail = "not-started", ""
    elif len(qas) < len(drafts):
        state, detail = "needs-qa", f"QA round {len(qas) + 1} missing for {os.path.basename(drafts[len(qas)])}"
    else:
        last = json.load(open(qas[-1]))
        open_ = [r["question_id"] for r in last if r["status"] != "APPROVED"]
        if open_ and len(qas) < 3:
            state, detail = "needs-revise", f"{len(open_)} to revise after round {len(qas)}"
        else:
            state, detail = "done", (f"{len(open_)} unresolved after 3 rounds (not served)" if open_ else "")
    rows.append((bid, state, len(drafts), len(qas), detail))
    if state != "done": todo.append(bid)
cons = sorted(os.path.basename(p).split(".")[0] for p in glob.glob(f"{BANK}/qa/*.consolidation.json"))
if "--todo" in sys.argv:
    print("\n".join(todo)); sys.exit(0)
for r in rows: print(f"{r[0]:9} {r[1]:13} drafts={r[2]} qa_rounds={r[3]} {r[4]}")
print(f"\nbatches done {sum(r[1]=='done' for r in rows)}/{len(rows)}; to do: {' '.join(todo) or 'none'}")
chs = sorted({b['chapter_id'] for b in plan}, key=lambda c: (c == 'COMP', c))
print("consolidated chapters:", " ".join(cons) or "none", "| pending:", " ".join(c for c in chs if c not in cons) or "none")
