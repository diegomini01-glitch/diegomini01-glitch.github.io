"""Integration tests for the AML platform database API. Run: python3 -m pytest project/aml/supabase/tests -q"""
import json, threading, collections
import psycopg, pytest
from psycopg.types.json import Jsonb
from conftest import Student, AmlError, call, new_user, age, contains_secret, DSN_ADMIN, DB


# ---------------------------------------------------------------- pure functions
def grade(db, qtype, correct, answer):
    return db.execute("select is_correct, partial from aml._grade(%s, %s, %s)", (qtype, Jsonb(correct), Jsonb(answer))).fetchone()

def test_grading_single_multi_tf(db):
    assert grade(db, "single", ["b"], {"selected": ["b"]}) == (True, 1)
    assert grade(db, "single", ["b"], {"selected": ["a"]})[0] is False
    assert grade(db, "multi", ["a", "c"], {"selected": ["c", "a"]})[0] is True
    ok, part = grade(db, "multi", ["a", "c"], {"selected": ["a"]})
    assert ok is False and float(part) == 0.5             # partial shown, never scored
    ok, part = grade(db, "multi", ["a", "c"], {"selected": ["a", "c", "d"]})
    assert ok is False and float(part) == 0.5             # extra wrong option => not correct
    assert grade(db, "truefalse", ["v"], {"selected": ["v"]})[0] is True
    assert grade(db, "single", ["b"], None)[0] is False

def test_grading_matching_ordering(db):
    cor = {"pairs": {"l1": "r2", "l2": "r3", "l3": "r1"}}
    assert grade(db, "matching", cor, {"pairs": {"l1": "r2", "l2": "r3", "l3": "r1"}})[0] is True
    ok, part = grade(db, "matching", cor, {"pairs": {"l1": "r2", "l2": "r1", "l3": "r3"}})
    assert ok is False and abs(float(part) - 1 / 3) < 1e-3
    assert grade(db, "matching", cor, {"pairs": {"l1": "r2", "l2": "r3"}})[0] is False
    assert grade(db, "ordering", {"order": ["i3", "i1", "i2"]}, {"order": ["i3", "i1", "i2"]})[0] is True
    assert grade(db, "ordering", {"order": ["i3", "i1", "i2"]}, {"order": ["i1", "i3", "i2"]})[0] is False

def test_answer_validation(db):
    content = {"options": [{"id": "a"}, {"id": "b"}, {"id": "c"}]}
    v = lambda t, c, a: db.execute("select aml._answer_valid(%s,%s,%s)", (t, Jsonb(c), Jsonb(a))).fetchone()[0]
    assert v("single", content, {"selected": ["a"]})
    assert not v("single", content, {"selected": ["a", "b"]})
    assert not v("single", content, {"selected": ["z"]})
    assert not v("multi", content, {"selected": ["a", "a"]})
    assert not v("single", content, {"selected": "a"})
    assert v("ordering", {"items": [{"id": "i1"}, {"id": "i2"}]}, {"order": ["i2", "i1"]})
    assert not v("ordering", {"items": [{"id": "i1"}, {"id": "i2"}]}, {"order": ["i2", "i2"]})

def test_mastery_formula(db):
    m = lambda e, d, md, days, st, ex: db.execute(
        "select aml._mastery_value(%s::numeric,%s::int,%s::int, now() - make_interval(days => %s::int), %s::int, %s::int, now())", (e, d, md, days, st, ex)).fetchone()[0]
    assert db.execute("select aml._mastery_value(0,0,0,null,-1,0,now())").fetchone()[0] is None   # never evaluated
    one = float(m(0.35, 1, 3, 0, 0, 1))
    assert one < 40                                    # one correct answer is not mastery
    five = float(m(0.8840, 3, 4, 0, 4, 5))
    assert 80 <= five <= 100
    stale = float(m(0.8840, 3, 4, 120, 4, 5))
    assert stale < five                                # retention decays

def test_spaced_repetition_intervals(db):
    s = Student(db)
    qs = [r[0] for r in db.execute("select question_id from aml.servable_questions where concept_id = (select concept_id from aml.servable_questions group by concept_id having count(*) >= 2 order by concept_id limit 1) order by question_id limit 2")]
    def rec(q, outcome):
        db.execute("select aml._record_answer(%s, %s, 1, %s, 1000, now())", (s.uid, q, outcome))
        return db.execute("select sr_stage, round(extract(epoch from (next_review_at - now()))/86400) from aml.student_concept_mastery where user_id=%s", (s.uid,)).fetchone()
    assert rec(qs[0], "correct") == (0, 1)
    assert rec(qs[0], "correct") == (0, 1)     # same question again: no promotion
    assert rec(qs[1], "correct") == (1, 3)
    assert rec(qs[0], "correct") == (2, 7)     # a different question than the last correct one
    assert rec(qs[1], "correct") == (3, 14)
    assert rec(qs[0], "correct") == (4, 30)
    assert rec(qs[1], "correct") == (4, 30)    # capped at 30 days
    st, days = rec(qs[1], "incorrect")
    assert st == 0 and days == 0               # failure: back to shortest interval, due now


# ---------------------------------------------------------------- generation and access control
def test_first_exam_ch1_composition_and_no_leaks(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False)
    assert st["total"] == 15 and st["status"] == "not_started"
    assert not contains_secret(st)
    rows = db.execute("""select q.question_id, qv.chapter_id, qv.family_id, qv.qa_status, q.selection_category
        from aml.exam_attempt_questions q join aml.question_versions qv using (question_id, version) where attempt_id=%s""", (st["id"],)).fetchall()
    assert len(rows) == 15 and len({r[0] for r in rows}) == 15 and len({r[2] for r in rows}) == 15
    assert all(r[1] == "CH1" and r[3] == "APPROVED" and r[4] == "new" for r in rows)
    meta = db.execute("select generation_meta from aml.exam_attempts where id=%s", (st["id"],)).fetchone()[0]
    assert meta["validation"]["ok"] is True
    assert meta["targets"] == {"E": 8, "M": 6, "A": 1, "theory": 11, "practice": 4}   # round-half-up, last bucket takes the remainder

def test_locked_chapter_rejected_by_backend(db):
    s = Student(db)
    with pytest.raises(AmlError) as e:
        s("aml_start_exam", "CH2", False)
    assert e.value.code == "AML_LOCKED"
    with pytest.raises(AmlError):
        s("aml_start_exam", "FINAL", False)

def test_never_serves_unapproved_or_disabled(db):
    s = Student(db)
    db.execute("update aml.questions set active=false, disabled_reason='test' where id='Q-CH1-0005'")
    try:
        seen = set()
        for i in range(25):
            st = s("aml_start_exam", "CH1", True)
            seen |= {r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s", (st["id"],))}
        assert not ({"Q-CH1-9001", "Q-CH1-9002", "Q-CH1-9003", "Q-CH1-0005"} & seen)
    finally:
        db.execute("update aml.questions set active=true, disabled_reason=null where id='Q-CH1-0005'")

def test_other_user_cannot_access_attempt(db):
    a, b = Student(db), Student(db)
    st = a("aml_start_exam", "CH1", False)
    for fn, args in (("aml_get_attempt", (st["id"],)), ("aml_reveal_question", (st["id"],)), ("aml_finish", (st["id"],)),
                     ("aml_attempt_result", (st["id"],)), ("aml_pause", (st["id"],))):
        with pytest.raises(AmlError) as e:
            b(fn, *args)
        assert e.value.code == "AML_NOT_FOUND"

def test_no_direct_table_access_and_anon_denied(db):
    s = Student(db)
    for sql in ("select * from aml.question_versions limit 1", "select * from aml.exam_attempts limit 1",
                "update aml.student_progress set passed_at = now()"):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with db.transaction():
                db.execute("set local role authenticated")
                db.execute(sql)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with db.transaction():
            db.execute("set local role anon")
            db.execute("select public.aml_dashboard()")
    with pytest.raises(AmlError) as e:          # authenticated role without a user id
        call(db, None, "aml_dashboard")
    assert e.value.code == "AML_AUTH"
    with pytest.raises(AmlError) as e:          # students are not admins
        s("aml_admin_overview")
    assert e.value.code == "AML_FORBIDDEN"
    with pytest.raises(psycopg.errors.InsufficientPrivilege):   # internal engine not callable
        with db.transaction():
            db.execute("set local role authenticated")
            db.execute("select aml._finalize(gen_random_uuid())")


# ---------------------------------------------------------------- timer, refresh, pause, recovery
def test_timer_server_side_refresh_does_not_reset(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False)
    aid = st["id"]
    r1 = s("aml_reveal_question", aid)
    assert r1["current"]["state"] == "revealed" and not contains_secret(r1)
    d1 = r1["current"]["deadline_at"]
    age(db, aid, 0, 5)
    r2 = s("aml_reveal_question", aid)                    # "refresh": same question, same deadline, less time
    r3 = s("aml_get_attempt", aid)
    assert r2["current"]["position"] == 0 and r3["current"]["position"] == 0
    d2 = db.execute("select deadline_at from aml.exam_attempt_questions where attempt_id=%s and position=0", (aid,)).fetchone()[0]
    assert r3["current"]["remaining_ms"] <= r1["current"]["time_limit_s"] * 1000 - 4500
    assert r3["current"]["question"] == r1["current"]["question"]
    assert r2["current"]["deadline_at"] == r3["current"]["deadline_at"]

def test_expiry_while_absent_only_affects_revealed_question(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    s("aml_reveal_question", aid)
    age(db, aid, 0, 3600)                                 # student left for an hour
    back = s("aml_get_attempt", aid)
    states = [r[0] for r in db.execute("select state from aml.exam_attempt_questions where attempt_id=%s order by position", (aid,))]
    assert states[0] == "timed_out" and set(states[1:]) == {"unseen"}
    assert back["current_index"] == 1 and back["current"]["state"] == "unseen"
    nxt = s("aml_reveal_question", aid)
    assert nxt["current"]["remaining_ms"] > (nxt["current"]["time_limit_s"] - 3) * 1000   # fresh full time

def test_late_submission_and_idempotency(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    s("aml_reveal_question", aid)
    ans = Jsonb(s.answer_for(aid, 0, True))
    lim = db.execute("select time_limit_s from aml.exam_attempt_questions where attempt_id=%s and position=0", (aid,)).fetchone()[0]
    age(db, aid, 0, lim + 1)                              # within the 2 s grace: accepted
    r = s("aml_submit_answer", aid, 0, ans, "req-grace-0001")
    assert r["result_state"] == "answered" and r.get("feedback") is None   # no correctness revealed during an exam
    again = s("aml_submit_answer", aid, 0, ans, "req-grace-0001")         # network retry
    assert again["duplicate"] is True and again["result_state"] == "answered"
    with pytest.raises(AmlError) as e:
        s("aml_submit_answer", aid, 0, ans, "req-other-0002")
    assert e.value.code == "AML_ALREADY_ANSWERED"
    s("aml_reveal_question", aid)
    age(db, aid, 1, 10_000)
    late = s("aml_submit_answer", aid, 1, Jsonb(s.answer_for(aid, 1, True)), "req-late-0003")
    assert late["result_state"] == "timed_out"
    row = db.execute("select state, answer, is_correct from aml.exam_attempt_questions where attempt_id=%s and position=1", (aid,)).fetchone()
    assert row == ("timed_out", None, False)

def test_cannot_answer_unrevealed_or_future(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    with pytest.raises(AmlError) as e:
        s("aml_submit_answer", aid, 0, Jsonb({"selected": ["a"]}), "req-unrev-001")
    assert e.value.code == "AML_NOT_REVEALED"
    with pytest.raises(AmlError) as e:
        s("aml_submit_answer", aid, 3, Jsonb({"selected": ["a"]}), "req-future-01")
    assert e.value.code == "AML_NOT_REVEALED"
    s("aml_reveal_question", aid)
    with pytest.raises(AmlError) as e:
        s("aml_submit_answer", aid, 0, Jsonb({"selected": ["zzz"]}), "req-bad-0001")
    assert e.value.code == "AML_BAD_ANSWER"

def test_pause_rules_and_cross_device_resume(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    s("aml_reveal_question", aid)
    with pytest.raises(AmlError) as e:
        s("aml_pause", aid)
    assert e.value.code == "AML_QUESTION_ACTIVE"
    s("aml_submit_answer", aid, 0, Jsonb(s.answer_for(aid, 0)), "req-pause-001")
    p = s("aml_pause", aid)
    assert p["status"] == "paused"
    other_device = psycopg.connect(DSN_ADMIN + f" dbname={DB}", autocommit=True)
    try:
        resumed = call(db, s.uid, "aml_start_exam", "CH1", False, conn_override=other_device)
        assert resumed["id"] == aid and resumed["resumed"] is True and resumed["current_index"] == 1
        before = [r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s order by position", (aid,))]
        dash = call(db, s.uid, "aml_dashboard", conn_override=other_device)
        assert dash["open_attempt"]["id"] == aid
        r = call(db, s.uid, "aml_reveal_question", aid, conn_override=other_device)
        assert r["status"] == "in_progress" and r["current"]["position"] == 1
        after = [r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s order by position", (aid,))]
        assert before == after
    finally:
        other_device.close()

def test_restart_records_abandoned_attempt_and_changes_exam(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    s("aml_reveal_question", aid)
    s("aml_submit_answer", aid, 0, Jsonb(s.answer_for(aid, 0, False)), "req-rst-0001")
    s("aml_reveal_question", aid)                            # revealed then restarted -> counted as timed out
    first = {r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s", (aid,))}
    st2 = s("aml_start_exam", "CH1", True)
    assert st2["id"] != aid
    assert db.execute("select status from aml.exam_attempts where id=%s", (aid,)).fetchone()[0] == "abandoned"
    hist = db.execute("select count(*), sum(exposures) from aml.student_question_history where user_id=%s", (s.uid,)).fetchone()
    assert hist == (2, 2)
    second = {r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s", (st2["id"],))}
    assert first != second


# ---------------------------------------------------------------- scoring, thresholds, unlocking
def test_full_pass_unlocks_next_and_is_idempotent(db):
    s = Student(db)
    r, aid = s.run_exam("CH1")
    assert r["ok"]
    assert s("aml_finish", aid)["duplicate"] is True
    res = s("aml_attempt_result", aid)
    assert res["result"]["correct"] == 15 and res["result"]["passed"] is True and res["result"]["classification"] == "Dominio avanzado"
    assert all(q["correction"]["correct"] is not None and q["correction"]["pdf_pages"] for q in res["questions"])
    assert res["next_chapter"]["id"] == "CH2"
    dash = s("aml_dashboard")
    ch = {c["id"]: c for c in dash["chapters"]}
    assert ch["CH1"]["status"] in ("Aprobado", "Pendiente de repaso") and ch["CH2"]["status"] == "Disponible" and ch["CH3"]["status"] == "Bloqueado"

def test_exact_threshold_passes_and_just_below_fails(db):
    s = Student(db)
    r, aid = s.run_exam("CH1", n_wrong=3)                    # 12/15 = 80 % exactly
    res = s("aml_attempt_result", aid)["result"]
    assert res["correct"] == 12 and res["passed"] is True and res["classification"] == "Aprobado"
    s2 = Student(db)
    r, aid = s2.run_exam("CH1", n_wrong=4)                   # 11/15 = 73.3 %
    res = s2("aml_attempt_result", aid)["result"]
    assert res["passed"] is False and res["classification"] == "Necesita repasar"
    with pytest.raises(AmlError):
        s2("aml_start_exam", "CH2", False)

def test_current_chapter_rule_is_mandatory(db):
    s = Student(db)
    s.pass_chapter("CH1")
    st = s("aml_start_exam", "CH2", False)
    meta = db.execute("select generation_meta from aml.exam_attempts where id=%s", (st["id"],)).fetchone()[0]
    assert (meta["n_current"], meta["n_previous"]) == (27, 3)
    # 6 current wrong: total 24/30 = 80 % but current 21/27 = 77.8 % -> must fail
    r, aid = s.run_exam("CH2", current_wrong=6)
    res = s("aml_attempt_result", aid)["result"]
    assert res["correct"] == 24 and res["current_correct"] == 21 and res["passed"] is False
    assert res["classification"] == "Necesita repasar"
    assert "CH3" not in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]

def test_unlock_never_revoked_and_best_score_kept(db):
    s = Student(db)
    s.pass_chapter("CH1")
    r, aid = s.run_exam("CH1", n_wrong=15)
    dash = {c["id"]: c for c in s("aml_dashboard")["chapters"]}
    assert dash["CH2"]["unlocked"] and float(dash["CH1"]["best_pct"]) == 100.0 and float(dash["CH1"]["last_pct"]) == 0.0
    assert dash["CH1"]["attempts"] == 2

def test_timeouts_count_as_zero(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    for p in range(15):
        s("aml_reveal_question", aid)
        if p < 2:
            age(db, aid, p, 10_000)
            s("aml_get_attempt", aid)
        else:
            s("aml_submit_answer", aid, p, Jsonb(s.answer_for(aid, p)), f"req-to-{p:04d}")
    s("aml_finish", aid)
    res = s("aml_attempt_result", aid)["result"]
    assert (res["correct"], res["timed_out"], res["passed"]) == (13, 2, True)   # 13/15 = 86.7 %

def test_finish_requires_all_questions(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False)
    with pytest.raises(AmlError) as e:
        s("aml_finish", st["id"])
    assert e.value.code == "AML_NOT_COMPLETE"
    with pytest.raises(AmlError) as e:
        s("aml_attempt_result", st["id"])
    assert e.value.code == "AML_NOT_FINISHED"

def test_post_exam_verification_blocks_tampered_grade(db):
    s = Student(db)
    _, aid = s.run_exam("CH1", n_wrong=5, finish=False)
    db.execute("update aml.exam_attempt_questions set is_correct = true where attempt_id=%s and position=0", (aid,))  # tamper
    r = s("aml_finish", aid)
    assert r["error"] == "needs_review"
    assert db.execute("select status from aml.exam_attempts where id=%s", (aid,)).fetchone()[0] == "needs_review"
    assert db.execute("select count(*) from aml.engine_errors where context='post_exam_verification_failed' and detail->>'attempt'=%s", (aid,)).fetchone()[0] == 1
    assert db.execute("select count(*) from aml.exam_results where attempt_id=%s", (aid,)).fetchone()[0] == 0
    assert db.execute("select passed_at from aml.student_progress where user_id=%s and chapter_id='CH1'", (s.uid,)).fetchone()[0] is None


# ---------------------------------------------------------------- adaptive retries
def test_retry_mix_after_failure(db):
    s = Student(db)
    s.pass_chapter("CH1")
    r, aid = s.run_exam("CH2", n_wrong=20)
    st = s("aml_start_exam", "CH2", False)
    cats = collections.Counter(r[0] for r in db.execute("select selection_category from aml.exam_attempt_questions where attempt_id=%s", (st["id"],)))
    meta = db.execute("select generation_meta from aml.exam_attempts where id=%s", (st["id"],)).fetchone()[0]
    assert meta["first_attempt"] is False
    # 27 current: 30 % failed = 8, 10 % reinforce = 3, 60 % new = 16; 3 previous
    assert cats["failed"] == 8 and cats["reinforce"] == 3 and cats["new"] == 16 and cats["previous"] == 3, (cats, meta["phases"])
    first = {r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s", (aid,))}
    retry = [r for r in db.execute("select question_id, selection_category from aml.exam_attempt_questions where attempt_id=%s", (st["id"],))]
    # failed concepts are re-tested with different questions while unseen variants exist (fallback step 4 otherwise)
    chosen = {q for q, c in retry}
    for q, c in retry:
        if c == "failed" and q in first:
            concept = db.execute("select concept_id from aml.servable_questions where question_id=%s", (q,)).fetchone()[0]
            alternatives = [r[0] for r in db.execute(
                "select s.question_id from aml.servable_questions s where s.concept_id=%s and s.chapter_id='CH2'", (concept,))]
            unused_unseen = [a for a in alternatives if a not in first and a not in chosen]
            assert not unused_unseen, (q, unused_unseen)

def test_practice_modes(db):
    s = Student(db)
    s.run_exam("CH1", n_wrong=6)
    rv = s("aml_start_practice", "review", Jsonb({}), 10, False, True)
    assert rv["total"] == 10 and rv["immediate_feedback"] is True
    chs = {r[0] for r in db.execute("select qv.chapter_id from aml.exam_attempt_questions q join aml.question_versions qv using (question_id, version) where attempt_id=%s", (rv["id"],))}
    assert chs == {"CH1"}                                    # only unlocked material
    s("aml_reveal_question", rv["id"])
    fb = s("aml_submit_answer", rv["id"], 0, Jsonb(s.answer_for(rv["id"], 0, False)), "req-prac-0001")
    assert fb["feedback"]["is_correct"] is False and fb["feedback"]["explanation"]
    mk = s("aml_start_practice", "mistakes", Jsonb({}), 15, False, True)
    failed_concepts = {r[0] for r in db.execute("select concept_id from aml.student_concept_mastery where user_id=%s and incorrect+timeouts>0", (s.uid,))}
    got = {r[0] for r in db.execute("select qv.concept_id from aml.exam_attempt_questions q join aml.question_versions qv using (question_id, version) where attempt_id=%s", (mk["id"],))}
    assert got and got <= failed_concepts
    fr = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "difficulties": [1, 2], "types": ["single"]}), 5, True, False)
    rows = db.execute("select qv.difficulty, qv.qtype from aml.exam_attempt_questions q join aml.question_versions qv using (question_id, version) where attempt_id=%s", (fr["id"],)).fetchall()
    assert rows and all(d in (1, 2) and t == "single" for d, t in rows)
    with pytest.raises(AmlError):
        s("aml_start_exam", "CH2", False)                    # practice never unlocks

def test_concurrent_submissions_two_tabs(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False); aid = st["id"]
    s("aml_reveal_question", aid)
    ans = Jsonb(s.answer_for(aid, 0))
    out = []
    def tab(i):
        c = psycopg.connect(DSN_ADMIN + f" dbname={DB}", autocommit=True)
        try:
            out.append(("ok", call(db, s.uid, "aml_submit_answer", aid, 0, ans, f"req-tab{i}-0001", conn_override=c)["result_state"]))
        except AmlError as e:
            out.append(("err", e.code))
        finally:
            c.close()
    ts = [threading.Thread(target=tab, args=(i,)) for i in range(4)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert sorted(out).count(("ok", "answered")) == 1 and sorted(out).count(("err", "AML_ALREADY_ANSWERED")) == 3, out
    assert db.execute("select current_index from aml.exam_attempts where id=%s", (aid,)).fetchone()[0] == 1

def test_question_versioning_preserves_history(db):
    s = Student(db)
    r, aid = s.run_exam("CH1")
    q0, v0 = db.execute("select question_id, version from aml.exam_attempt_questions where attempt_id=%s and position=0", (aid,)).fetchone()
    old = db.execute("select * from aml.question_versions where question_id=%s and version=%s", (q0, v0)).fetchone()
    cols = [d.name for d in db.execute("select * from aml.question_versions limit 0").description]
    row = dict(zip(cols, old)); row["version"] = v0 + 1; row["stem"] = "[TEST] versión corregida"
    for k in ("created_at", "updated_at", "qa_date"): row[k] = str(row[k]) if row[k] else None
    res = call(db, db.admin_id, "aml_admin_import", Jsonb({"questions": [row]}))
    assert res["questions_written"] == 1
    assert db.execute("select current_version from aml.questions where id=%s", (q0,)).fetchone()[0] == v0 + 1
    hist = s("aml_attempt_result", aid)
    assert hist["questions"][0]["version"] == v0 and hist["questions"][0]["question"]["stem"] != "[TEST] versión corregida"
    row["stem"] = "otra cosa"
    clash = call(db, db.admin_id, "aml_admin_import", Jsonb({"questions": [row]}))
    assert clash["conflicts"] == [f"{q0} v{v0 + 1}"]            # versions are immutable

def test_report_question_and_admin_queue(db):
    s = Student(db)
    r, aid = s.run_exam("CH1")
    qid = db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s and position=0", (aid,)).fetchone()[0]
    assert s("aml_report_question", aid, qid, "La opción b también parece correcta")["ok"]
    ov = call(db, db.admin_id, "aml_admin_overview")
    rep = [x for x in ov["reports"] if x["question_id"] == qid]
    assert rep and rep[0]["status"] == "open"
    call(db, db.admin_id, "aml_admin_update_report", rep[0]["id"], "confirmed_error", "test")
    assert db.execute("select active from aml.questions where id=%s", (qid,)).fetchone()[0] is False
    db.execute("update aml.questions set active=true, disabled_reason=null where id=%s", (qid,))

def test_final_exam_unlock_and_coverage(db):
    s = Student(db)
    for ch in ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8"]:
        s.pass_chapter(ch)
        assert "FINAL" not in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]
    s.pass_chapter("COMP")
    assert "FINAL" in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]
    st = s("aml_start_exam", "FINAL", False)
    assert st["total"] == 60
    per = collections.Counter(r[0] for r in db.execute("select qv.chapter_id from aml.exam_attempt_questions q join aml.question_versions qv using (question_id, version) where attempt_id=%s", (st["id"],)))
    assert set(per) == {"CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "COMP"}
    assert min(per.values()) >= 4 and max(per.values()) <= 12, per
    r, aid = s.run_exam("FINAL", n_wrong=10)                  # 50/60 = 83.3 % < 85 %
    assert s("aml_attempt_result", aid)["result"]["passed"] is False
    r, aid = s.run_exam("FINAL", n_wrong=9)                   # 51/60 = 85 %
    assert s("aml_attempt_result", aid)["result"]["passed"] is True
    summ = s("aml_study_summary")
    assert summ["final"]["passed"] is True


def test_exclusive_questions_never_share_an_exam(db):
    ids = [r[0] for r in db.execute("select question_id from aml.servable_questions where chapter_id='CH1' order by question_id limit 30")]
    pairs = [(ids[i], ids[i + 1]) for i in range(0, 30, 2)]
    for a, b in pairs:
        db.execute("update aml.question_versions set exclusive_with = array[%s] where question_id=%s", (b, a))
    try:
        s = Student(db)
        for _ in range(30):
            st = s("aml_start_exam", "CH1", True)
            got = {r[0] for r in db.execute("select question_id from aml.exam_attempt_questions where attempt_id=%s", (st["id"],))}
            assert not any(a in got and b in got for a, b in pairs)
            assert st["total"] == 15
    finally:
        db.execute("update aml.question_versions set exclusive_with = '{}' where question_id = any(%s)", ([a for a, _ in pairs],))


def test_allowlist_blocks_unknown_and_unverified_accounts(db):
    import uuid as _u
    stranger = str(_u.uuid4())
    db.execute("insert into auth.users (id, email) values (%s, %s)", (stranger, f"{stranger}@gmail.com"))
    for fn, args in (("aml_dashboard", ()), ("aml_start_exam", ("CH1", False)), ("aml_catalog", ())):
        with pytest.raises(AmlError) as e:
            call(db, stranger, fn, *args)
        assert e.value.code == "AML_NOT_ALLOWED"
    assert call(db, stranger, "aml_whoami")["allowed"] is False
    assert call(db, stranger, "aml_is_admin") is False
    unverified = str(_u.uuid4())
    db.execute("insert into auth.users (id, email, email_confirmed_at) values (%s, %s, null)", (unverified, f"{unverified}@test.local"))
    db.execute("insert into aml.allowed_users (email) values (%s)", (f"{unverified}@test.local",))
    with pytest.raises(AmlError) as e:
        call(db, unverified, "aml_dashboard")
    assert e.value.code == "AML_NOT_ALLOWED"
    s = Student(db)
    assert call(db, s.uid, "aml_whoami")["allowed"] is True
    with pytest.raises(AmlError) as e:
        s("aml_admin_allow_email", "someone@gmail.com", "admin", True)    # students cannot grant access
    assert e.value.code == "AML_FORBIDDEN"
    assert call(db, db.admin_id, "aml_admin_allow_email", f"{stranger}@GMAIL.com", "student", True)["ok"]
    assert call(db, stranger, "aml_whoami")["allowed"] is True             # case-insensitive
    assert call(db, stranger, "aml_dashboard")["chapters"]


def test_result_links_and_weakest_concepts(db):
    # exam-testing-agent findings (2026-11-30): topic/article page links come from the rule's own page, and a perfect
    # first attempt must not list "weakest concepts" (one correct answer is low evidence, not weakness)
    s = Student(db)
    r, aid = s.run_exam("CH1")
    res = s("aml_attempt_result", aid)
    assert res["recommendations"]["weakest_concepts"] == []
    pages = {row[0]: row[1] for row in db.execute("""select qv.topic_id, min(c.pdf_pages[1]) from aml.exam_attempt_questions q
        join aml.question_versions qv using (question_id, version) join aml.concepts c on c.id = qv.concept_id
        where q.attempt_id = %s group by 1""", (aid,))}
    assert all(t["pdf_page"] == pages[t["topic_id"]] for t in res["by_topic"])
    s2 = Student(db)
    r2, aid2 = s2.run_exam("CH1", n_wrong=5)
    rec = s2("aml_attempt_result", aid2)["recommendations"]
    assert rec["review_articles"] and rec["weakest_concepts"], rec
    failed = {row[0] for row in db.execute("""select qv.concept_id from aml.exam_attempt_questions q
        join aml.question_versions qv using (question_id, version) where q.attempt_id = %s and not q.is_correct""", (aid2,))}
    assert {c["concept_id"] for c in rec["weakest_concepts"]} <= failed


def test_answer_with_missing_field_is_rejected(db):
    # final QA audit I-1: a missing "pairs"/"order"/"selected" field must be AML_BAD_ANSWER, never stored as an answer
    v = lambda t, c, a: db.execute("select aml._answer_valid(%s, %s, %s)", (t, Jsonb(c), Jsonb(a))).fetchone()[0]
    m = {"left": [{"id": "l1"}], "right": [{"id": "r1"}]}
    assert v("matching", m, {"selected": ["zzz"]}) is False and v("matching", m, {"pairs": {"l1": "r1"}}) is True
    assert v("ordering", {"items": [{"id": "a"}]}, {"selected": ["a"]}) is False
    assert v("single", {"options": [{"id": "a"}]}, {"order": ["a"]}) is False
