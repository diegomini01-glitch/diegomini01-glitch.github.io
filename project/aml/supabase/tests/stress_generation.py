"""Examination-generation stress test (REQUIREMENTS R-TEST-STRESS).

>= 1,000 generated exams per module (+ final) over synthetic learner profiles, on an isolated database.
Usage: python3 stress_generation.py [--per-chapter 1000] [--db aml_stress] [--out report.json]
"""
import argparse, collections, json, os, random, statistics, sys, time, uuid
import psycopg
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../devserver"))
ORDER = ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "COMP"]
PROFILES = ["fresh", "strong", "weak", "retry", "exhausted"]


def make_user(c, chapter, profile, rnd):
    uid = str(uuid.uuid4())
    c.execute("insert into auth.users (id, email) values (%s, %s)", (uid, f"{uid}@stress.local"))
    c.execute("insert into aml.student_settings (user_id, is_test_user) values (%s, true)", (uid,))
    target = chapter if chapter != "FINAL" else None
    passed = ORDER[:ORDER.index(target)] if target else ORDER[:]
    for ch in passed:
        c.execute("""insert into aml.student_progress (user_id, chapter_id, unlocked_at, passed_at) values (%s, %s, now() - interval '50 days', now() - interval '10 days')
                     on conflict (user_id, chapter_id) do update set passed_at = excluded.passed_at""", (uid, ch))
    if target:
        c.execute("insert into aml.student_progress (user_id, chapter_id, unlocked_at) values (%s, %s, now()) on conflict do nothing", (uid, target))
    # histories
    pool = [r[0] for r in c.execute("select question_id from aml.servable_questions where chapter_id = any(%s)", (passed + ([target] if target else []),))]
    if profile == "fresh":
        seen = []
    elif profile == "exhausted" and target:
        seen = [q for q in pool if q.startswith(f"Q-{target}-")]
        seen = seen[: int(len(seen) * 0.9)]
    else:
        seen = rnd.sample(pool, min(len(pool), {"strong": 250, "weak": 250, "retry": 120, "exhausted": 400}[profile]))
    acc = {"strong": 0.9, "weak": 0.35, "retry": 0.5, "exhausted": 0.7, "fresh": 0}[profile]
    for q in seen:
        days = rnd.randint(0, 40)
        for _ in range(rnd.randint(1, 3)):
            outcome = "correct" if rnd.random() < acc else ("incorrect" if rnd.random() < 0.8 else "timeout")
            c.execute("select aml._record_answer(%s, %s, (select current_version from aml.questions where id=%s), %s, %s, now() - make_interval(days => %s))",
                      (uid, q, q, outcome, rnd.randint(5000, 60000), days))
    if profile in ("retry", "weak", "exhausted") and target:
        c.execute("""insert into aml.exam_attempts (user_id, chapter_id, mode, status, attempt_no, seed, total, grading_config, completed_at)
                     values (%s, %s, 'exam', 'failed', 1, 1, 1, '{}'::jsonb, now() - interval '1 day')""", (uid, target))
    return uid


def run(args):
    c = psycopg.connect(f"host=localhost user=tester password=tester dbname={args.db}", autocommit=True)
    rnd = random.Random(20261129)
    report = {}
    for chapter in (args.chapters.split(",") if args.chapters else ORDER + ["FINAL"]):
        n_q = c.execute("select exam_questions from aml.chapters where id=%s", (chapter,)).fetchone()[0]
        users = {p: make_user(c, chapter, p, rnd) for p in PROFILES if not (chapter == "FINAL" and p == "exhausted")}
        st = collections.Counter(); bands = collections.defaultdict(list); fallbacks = collections.Counter(); cats = collections.Counter()
        used = collections.Counter(); prev_max_share = []; t0 = time.time(); invalid = []; fam_dups = 0; module_min = []
        per_user = args.per_chapter // len(users) + 1
        for profile, uid in users.items():
            for i in range(per_user):
                seed = rnd.getrandbits(52)
                with c.transaction():
                    gen = c.execute("select aml._generate(%s, %s, 'exam', %s, %s, '{}'::jsonb)", (uid, chapter, seed, n_q)).fetchone()[0]
                    val = c.execute("select aml._validate_generation(%s, %s, 'exam', %s, %s)", (uid, chapter, n_q, psycopg.types.json.Jsonb(gen))).fetchone()[0]
                st["generated"] += 1
                items = gen["items"]; meta = gen["meta"]
                if not val["ok"]:
                    st["invalid"] += 1; invalid.append({"profile": profile, "errors": val["errors"]})
                if len({x["qid"] for x in items}) != len(items): st["duplicate_ids"] += 1
                if len({x["family_id"] for x in items}) != len(items): fam_dups += 1
                if len(items) != n_q: st["wrong_length"] += 1
                for x in items: used[x["qid"]] += 1; cats[x["category"]] += 1
                for f in meta["fallbacks"]: fallbacks[f] += 1
                for k in ("E", "M", "A", "theory", "practice"):
                    if meta.get("targets"): bands[k].append(meta["achieved"][k] - meta["targets"][k])
                prev = collections.Counter(x["chapter_id"] for x in items if not x["is_current"])
                if prev: prev_max_share.append(max(prev.values()) / sum(prev.values()))
                if chapter == "FINAL": module_min.append(min(collections.Counter(x["chapter_id"] for x in items).values()))
                cur_n = sum(1 for x in items if x["is_current"])
                if chapter not in ("CH1", "FINAL") and cur_n != meta["n_current"] and "previous_replaced_by_current" not in meta["fallbacks"]:
                    st["wrong_split"] += 1
            st["users"] += 1
        pool = c.execute("select count(*) from aml.servable_questions where chapter_id = %s", (chapter,)).fetchone()[0] if chapter != "FINAL" else \
               c.execute("select count(*) from aml.servable_questions").fetchone()[0]
        report[chapter] = {
            "generated": st["generated"], "invalid": st["invalid"], "duplicate_ids": st["duplicate_ids"], "wrong_length": st["wrong_length"],
            "wrong_split": st["wrong_split"], "exams_with_family_repeat": fam_dups,
            "distinct_questions_used": len(used), "pool": pool, "max_uses_single_question": max(used.values()),
            "mean_abs_deviation_from_targets": {k: round(statistics.mean(abs(v) for v in vs), 2) for k, vs in bands.items()},
            "max_abs_deviation_from_targets": {k: max(abs(v) for v in vs) for k, vs in bands.items()},
            "category_mix": dict(cats), "fallbacks": dict(fallbacks),
            "previous_max_single_chapter_share_mean": round(statistics.mean(prev_max_share), 3) if prev_max_share else None,
            "final_min_questions_per_module": min(module_min) if module_min else None,
            "invalid_examples": invalid[:3], "seconds": round(time.time() - t0, 1)}
        print(chapter, json.dumps(report[chapter], ensure_ascii=False), flush=True)
    json.dump(report, open(args.out, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-chapter", type=int, default=1000); ap.add_argument("--db", default="aml_stress")
    ap.add_argument("--out", default=os.path.join(HERE, "stress_report.json"))
    ap.add_argument("--chapters", default=None, help="comma-separated subset, e.g. CH8,FINAL")
    run(ap.parse_args())
