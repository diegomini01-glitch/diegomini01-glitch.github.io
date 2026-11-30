"""Tests for migrations 015 (opaque option ids), 016 (section mastery) and 017 (audited result corrections)."""
import re, threading, collections, hashlib
import psycopg, pytest
from psycopg.types.json import Jsonb
from conftest import Student, AmlError, call, new_user, age, DSN_ADMIN, DB

TOKEN = re.compile(r"^x[0-9a-f]{16}$")
TYPES = ("single", "multi", "truefalse", "matching", "ordering")


# ---------------------------------------------------------------- helpers
def real_ids(db, qid, version):
    content = db.execute("select content from aml.question_versions where question_id=%s and version=%s", (qid, version)).fetchone()[0]
    return {o["id"] for g in ("options", "left", "right", "items") for o in (content.get(g) or [])}


def ids_in_question(q):
    return [o["id"] for g in ("options", "left", "right", "items") for o in (q.get(g) or [])] if q else []


def ids_in_answer(a):
    if not a:
        return []
    if isinstance(a, list):
        return list(a)
    out = list(a.get("selected") or []) + list(a.get("order") or [])
    for k, v in (a.get("pairs") or {}).items():
        out += [k, v]
    return out


def ids_in_correction(c):
    if not c:
        return []
    return ids_in_answer(c.get("correct")) + list((c.get("option_explanations") or {}).keys())


def assert_opaque(db, qid, version, *id_lists):
    real = real_ids(db, qid, version)
    seen = [x for lst in id_lists for x in lst]
    assert seen, "nothing to check"
    assert not (set(seen) & real), (qid, set(seen) & real)
    assert all(TOKEN.match(x) for x in seen), seen


def id_map(db, aid, pos):
    return db.execute("select id_map from aml.exam_attempt_questions where attempt_id=%s and position=%s", (aid, pos)).fetchone()[0]


def qrow(db, aid, pos):
    return db.execute("select question_id, version, state, is_correct, answer, is_current_chapter from aml.exam_attempt_questions "
                      "where attempt_id=%s and position=%s", (aid, pos)).fetchone()


def admin(db, fn, *args):
    return call(db, db.admin_id, fn, *args)


def run_positions(s, chapter, wrong_fn, restart=False):
    """Runs a formal exam; wrong_fn(rows) -> set of positions answered wrongly (rows: position, is_current)."""
    st = s("aml_start_exam", chapter, restart)
    aid = st["id"]
    rows = s.db.execute("select position, is_current_chapter from aml.exam_attempt_questions where attempt_id=%s order by position", (aid,)).fetchall()
    wrong = set(wrong_fn(rows))
    for p in range(st["total"]):
        s("aml_reveal_question", aid)
        s("aml_submit_answer", aid, p, Jsonb(s.answer_for(aid, p, p not in wrong)), f"req-{aid}-{p}")
    assert s("aml_finish", aid)["ok"]
    return aid, wrong


# ================================================================ 015 opaque option identifiers
@pytest.mark.parametrize("qtype", TYPES)
def test_opaque_ids_grading_each_type(db, qtype):
    s = Student(db)
    st = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "types": [qtype]}), 3, False, True)
    aid = st["id"]
    for p, right in ((0, True), (1, False), (2, True)):
        r = s("aml_reveal_question", aid)
        q = r["current"]["question"]
        assert q["type"] == qtype
        qid, ver = qrow(db, aid, p)[:2]
        assert_opaque(db, qid, ver, ids_in_question(q))
        ans = s.answer_for(aid, p, right)
        assert_opaque(db, qid, ver, ids_in_answer(ans))
        fb = s("aml_submit_answer", aid, p, Jsonb(ans), f"req-op-{aid}-{p}")["feedback"]
        assert fb["is_correct"] is right
        assert_opaque(db, qid, ver, ids_in_correction(fb))
        _, _, state, is_correct, stored, _ = qrow(db, aid, p)
        assert state == "answered" and is_correct is right
        assert set(ids_in_answer(stored)) <= real_ids(db, qid, ver)            # the database keeps real ids
        assert stored == s.real_answer_for(aid, p, right)
        # the displayed answer echo in the correction view refers to the tokens the student saw
        assert set(ids_in_question(q)) >= set(ids_in_answer(fb["correct"]) if qtype != "matching" else
                                              list(fb["correct"]["pairs"].values()) + list(fb["correct"]["pairs"].keys()))


def test_unknown_or_real_ids_are_bad_answers(db):
    s = Student(db)
    st = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "types": ["matching"]}), 2, False, True)
    aid = st["id"]
    s("aml_reveal_question", aid)
    real = s.real_answer_for(aid, 0)
    opaque = s.answer_for(aid, 0)
    for bad in (real,                                                         # real ids are not accepted any more
                {"pairs": {**opaque["pairs"], next(iter(opaque["pairs"])): "x0000000000000000"}},   # unknown right token
                {"pairs": {"x0000000000000000": next(iter(opaque["pairs"].values()))}},          # unknown left token
                {"pairs": {k: 1 for k in opaque["pairs"]}}, {"selected": ["x0000000000000000"]}, {}):
        with pytest.raises(AmlError) as e:
            s("aml_submit_answer", aid, 0, Jsonb(bad), "req-bad-answer-0001")
        assert e.value.code == "AML_BAD_ANSWER", bad
    # tokens of another attempt of the same student are meaningless here
    st2 = s("aml_start_practice", "review", Jsonb({}), 2, False, True)
    s("aml_reveal_question", st2["id"])
    other = id_map(db, st2["id"], 0)
    foreign = [t for g in other.values() for t in g.values()]
    with pytest.raises(AmlError) as e:
        s("aml_submit_answer", aid, 0, Jsonb({"selected": foreign[:1]}), "req-bad-answer-0002")
    assert e.value.code == "AML_BAD_ANSWER"
    assert s("aml_submit_answer", aid, 0, Jsonb(opaque), "req-good-answer-01")["feedback"]["is_correct"] is True


def test_no_real_id_in_any_student_payload_exam(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False)
    aid = st["id"]
    seen_types = set()
    for p in range(st["total"]):
        r = s("aml_reveal_question", aid)
        q = r["current"]["question"]
        qid, ver = r["current"]["question_id"], qrow(db, aid, p)[1]
        seen_types.add(q["type"])
        draft = s.answer_for(aid, p, False)
        assert s("aml_save_draft", aid, p, Jsonb(draft))["ok"]
        g = s("aml_get_attempt", aid)
        assert g["current"]["draft"] == draft                                   # draft echoed in tokens
        stored_draft = db.execute("select draft from aml.exam_attempt_questions where attempt_id=%s and position=%s", (aid, p)).fetchone()[0]
        assert stored_draft == s.real_answer_for(aid, p, False)                # ...and stored with real ids
        assert_opaque(db, qid, ver, ids_in_question(q), ids_in_question(g["current"]["question"]), ids_in_answer(g["current"]["draft"]))
        sub = s("aml_submit_answer", aid, p, Jsonb(s.answer_for(aid, p, p % 3 != 0)), f"req-leak-{aid}-{p}")
        assert sub.get("feedback") is None
        dup = s("aml_submit_answer", aid, p, Jsonb(s.answer_for(aid, p, p % 3 != 0)), f"req-leak-{aid}-{p}")
        assert dup["duplicate"] is True                                        # idempotent retry still works
    assert s("aml_finish", aid)["ok"]
    res = s("aml_attempt_result", aid)
    for item in res["questions"]:
        assert_opaque(db, item["question_id"], item["version"], ids_in_question(item["question"]), ids_in_answer(item["answer"]),
                      ids_in_correction(item["correction"]))
        # every id in the answer/correction is one the student saw in the question payload
        shown = set(ids_in_question(item["question"]))
        assert set(ids_in_answer(item["answer"])) <= shown and set(ids_in_correction(item["correction"])) <= shown
    assert res["result"]["correct"] == st["total"] - len([p for p in range(st["total"]) if p % 3 == 0])
    assert len(seen_types) >= 3


def test_ordering_never_shown_solved_and_untouched_order_is_wrong(db):
    s = Student(db)
    st = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "types": ["ordering"]}), 3, False, True)
    aid = st["id"]
    for p in range(3):
        r = s("aml_reveal_question", aid)
        displayed = [x["id"] for x in r["current"]["question"]["items"]]
        fb = s("aml_submit_answer", aid, p, Jsonb({"order": displayed}), f"req-ord-{aid}-{p}")["feedback"]
        assert fb["is_correct"] is False and fb["correct"]["order"] != displayed


def test_tokens_differ_between_attempts_and_are_not_derivable(db):
    a, b = Student(db), Student(db)
    sa = a("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "types": ["single"]}), 40, False, True)
    sb = b("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "types": ["single"]}), 40, False, True)
    ma = {r[0]: (r[1], r[2]) for r in db.execute("select question_id, id_map, position from aml.exam_attempt_questions where attempt_id=%s", (sa["id"],))}
    mb = {r[0]: (r[1], r[2]) for r in db.execute("select question_id, id_map, position from aml.exam_attempt_questions where attempt_id=%s", (sb["id"],))}
    common = set(ma) & set(mb)
    assert len(common) >= 5
    for qid in common:
        ta, tb = ma[qid][0]["options"], mb[qid][0]["options"]
        assert set(ta) == set(tb)                                  # same real ids ...
        assert not (set(ta.values()) & set(tb.values()))           # ... but no token in common
        assert len(set(ta.values())) == len(ta)                    # unique inside the question
        # not derivable from client-visible data (attempt id, position, question id, real id) by obvious hashes
        for aid, (m, pos) in ((sa["id"], ma[qid]), (sb["id"], mb[qid])):
            for rid, tok in m["options"].items():
                for parts in ((aid, pos, rid), (aid, qid, rid), (qid, rid), (aid, rid), (rid,)):
                    for sep in ("", "/", ":", "-", "|"):
                        cand = hashlib.md5(sep.join(map(str, parts)).encode()).hexdigest()
                        assert tok[1:] not in (cand[:16], cand[-16:])
    # same content, two generations -> different maps; position of the real "a" among sorted tokens is uniform-ish
    content = Jsonb({"options": [{"id": x} for x in "abcde"]})
    maps = [db.execute("select aml._new_id_map(%s)", (content,)).fetchone()[0] for _ in range(400)]
    assert len({m["options"]["a"] for m in maps}) == 400
    first = collections.Counter(min(m["options"], key=lambda k: m["options"][k]) for m in maps)
    assert all(40 <= first[k] <= 130 for k in "abcde"), first   # expected 80 each


def test_legacy_rows_without_map_keep_working(db):
    s = Student(db)
    st = s("aml_start_exam", "CH1", False)
    aid = st["id"]
    db.execute("update aml.exam_attempt_questions set id_map = null where attempt_id=%s", (aid,))   # rows created before 015
    for p in range(st["total"]):
        r = s("aml_reveal_question", aid)
        assert set(ids_in_question(r["current"]["question"])) <= real_ids(db, *qrow(db, aid, p)[:2])
        ans = s.answer_for(aid, p, p != 0)
        assert ans == s.real_answer_for(aid, p, p != 0)                         # identity mapping
        s("aml_submit_answer", aid, p, Jsonb(ans), f"req-legacy-{aid}-{p}")
    assert s("aml_finish", aid)["ok"]
    res = s("aml_attempt_result", aid)
    assert res["result"]["correct"] == st["total"] - 1
    assert res["questions"][1]["answer"] == s.real_answer_for(aid, 1, True)


# ================================================================ 016 section mastery
def test_section_mastery_in_dashboard_and_summary(db):
    s = Student(db)
    d0 = s("aml_dashboard")
    secs = {x["id"]: x for x in d0["sections"]}
    assert list(secs) == ["CH2-S1", "CH2-S2", "CH2-S3"]
    assert secs["CH2-S1"]["label"].startswith("Sección 1.ª") and secs["CH2-S3"]["article_range"] == "Arts. 11–16"
    assert all(x["mastery"] is None and x["concepts_evaluated"] == 0 and x["concepts_total"] > 0 for x in secs.values())
    s.pass_chapter("CH1")
    s.run_exam("CH2", n_wrong=10)
    d = s("aml_dashboard")
    secs = {x["id"]: x for x in d["sections"]}
    assert sum(x["concepts_evaluated"] for x in secs.values()) > 0
    for sid, x in secs.items():
        exp = db.execute("""select round(avg(aml._mastery_value(sm.ewma, cardinality(sm.distinct_correct_questions), sm.max_difficulty_correct,
                 sm.last_correct_at, sm.sr_stage, sm.exposures, now())), 1), count(*)
                 from aml.student_concept_mastery sm join aml.concepts c on c.id = sm.concept_id
                 where sm.user_id=%s and c.section_id=%s and sm.exposures > 0
                   and exists (select 1 from aml.servable_questions q where q.concept_id = c.id)""", (s.uid, sid)).fetchone()
        assert x["concepts_evaluated"] == exp[1]
        assert (x["mastery"] is None and exp[0] is None) or abs(float(x["mastery"]) - float(exp[0])) < 0.11
        answered = db.execute("""select count(*), count(*) filter (where q.is_correct) from aml.exam_attempt_questions q
                 join aml.exam_attempts a on a.id = q.attempt_id join aml.question_versions qv using (question_id, version)
                 where a.user_id=%s and qv.section_id=%s and q.state in ('answered','timed_out')""", (s.uid, sid)).fetchone()
        assert (x["answered"], x["correct"]) == answered
    summ = s("aml_study_summary")
    assert [x["id"] for x in summ["by_section_mastery"]] == ["CH2-S1", "CH2-S2", "CH2-S3"]
    assert summ["by_section_mastery"] == d["sections"]


# ================================================================ 017 corrections
def test_admin_correction_rpcs_forbidden_for_students(db):
    s = Student(db)
    r, aid = s.run_exam("CH1", n_wrong=4)
    qid = qrow(db, aid, 0)[0]
    for fn, args in (("aml_admin_correct_result", (aid, qid, "motivo suficientemente largo", None)),
                     ("aml_admin_credit_question", (aid, qid, "motivo suficientemente largo")),
                     ("aml_admin_affected_attempts", (qid, None, None)),
                     ("aml_admin_correction_history", (aid, None)),
                     ("aml_admin_correction_candidates", ())):
        with pytest.raises(AmlError) as e:
            s(fn, *args)
        assert e.value.code == "AML_FORBIDDEN", fn
    assert db.execute("select count(*) from aml.result_corrections where attempt_id=%s", (aid,)).fetchone()[0] == 0
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with db.transaction():
            db.execute("set local role authenticated")
            db.execute("select aml._correct_result(gen_random_uuid(), gen_random_uuid(), 'x', 'x', null)")


def test_correction_preserves_original_updates_everything_and_is_idempotent(db):
    s = Student(db)
    aid, wrong = run_positions(s, "CH1", lambda rows: [r[0] for r in rows[:4]])     # 11/15 = 73.3 % -> fail
    before = s("aml_attempt_result", aid)
    assert before["result"]["passed"] is False and before["correction"] is None
    pos = min(wrong)
    qid, ver, state, _, orig_answer, _ = qrow(db, aid, pos)
    concept = db.execute("select concept_id from aml.question_versions where question_id=%s and version=%s", (qid, ver)).fetchone()[0]
    m_before = db.execute("select correct, incorrect, mastery from aml.student_concept_mastery where user_id=%s and concept_id=%s", (s.uid, concept)).fetchone()
    with pytest.raises(AmlError) as e:
        admin(db, "aml_admin_correct_result", aid, qid, "corto", None)
    assert e.value.code == "AML_BAD_REQUEST"
    aff = admin(db, "aml_admin_affected_attempts", qid, None, None)
    mine = [x for x in aff["attempts"] if x["attempt_id"] == aid]
    assert mine and mine[0]["status"] == "affected" and mine[0]["answer"] == orig_answer

    out = admin(db, "aml_admin_correct_result", aid, qid, "Error confirmado: dos opciones correctas", None)
    assert out["ok"] and out["passed"] is True and out["passed_before"] is False and float(out["pct"]) == 80.0
    assert out["unlocked"] == ["CH2"] and out["mastery_method"] == "replay"

    # original result and per-question original preserved; answer history untouched
    orig = db.execute("select original, pct, passed, correct, incorrect from aml.exam_results where attempt_id=%s", (aid,)).fetchone()
    assert float(orig[0]["pct"]) == pytest.approx(73.333) and orig[0]["passed"] is False and orig[0]["correct"] == 11
    assert (float(orig[1]), orig[2], orig[3], orig[4]) == (80.0, True, 12, 3)
    row = db.execute("select state, is_correct, answer, original_outcome from aml.exam_attempt_questions where attempt_id=%s and position=%s", (aid, pos)).fetchone()
    assert row[0] == state and row[1] is True and row[2] == orig_answer
    assert row[3]["is_correct"] is False and row[3]["state"] == state and row[3]["answer"] == orig_answer
    # progress and unlock via the normal rules
    prog = db.execute("select passed_at, best_pct, best_attempt_id from aml.student_progress where user_id=%s and chapter_id='CH1'", (s.uid,)).fetchone()
    completed = db.execute("select completed_at, status from aml.exam_attempts where id=%s", (aid,)).fetchone()
    assert prog[0] == completed[0] and float(prog[1]) == 80.0 and str(prog[2]) == aid and completed[1] == "passed"
    assert "CH2" in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]
    # mastery recomputed from the answer history with the corrected outcome
    m_after = db.execute("select correct, incorrect, mastery from aml.student_concept_mastery where user_id=%s and concept_id=%s", (s.uid, concept)).fetchone()
    assert m_after[0] == m_before[0] + 1 and m_after[1] == m_before[1] - 1 and m_after[2] >= m_before[2]
    replay = db.execute("select aml._mastery_fp(aml._replay_concept(%s, %s)) = aml._mastery_fp(m) from aml.student_concept_mastery m "
                        "where user_id=%s and concept_id=%s", (s.uid, concept, s.uid, concept)).fetchone()[0]
    assert replay is True
    # history complete
    hist = admin(db, "aml_admin_correction_history", aid, None)
    assert len(hist) == 1
    h = hist[0]
    assert h["actor_email"] == "admin@test.local" and h["reason"].startswith("Error confirmado") and h["created_at"]
    assert float(h["original_result"]["pct"]) == pytest.approx(73.333) and float(h["corrected_result"]["pct"]) == 80.0
    assert h["original_result"]["passed"] is False and h["corrected_result"]["passed"] is True
    assert h["original_question"]["is_correct"] is False and h["corrected_question"]["is_correct"] is True and h["unlocked"] == ["CH2"]
    # idempotent
    again = admin(db, "aml_admin_correct_result", aid, qid, "Error confirmado: dos opciones correctas", None)
    assert again["duplicate"] is True
    legacy = admin(db, "aml_admin_credit_question", aid, qid, "Error confirmado: dos opciones correctas")
    assert legacy["duplicate"] is True
    assert db.execute("select count(*) from aml.result_corrections where attempt_id=%s", (aid,)).fetchone()[0] == 1
    assert db.execute("select correct from aml.exam_results where attempt_id=%s", (aid,)).fetchone()[0] == 12
    # a question that was already correct is never "corrected"
    ok_pos = next(p for p in range(15) if p not in wrong)
    assert admin(db, "aml_admin_correct_result", aid, qrow(db, aid, ok_pos)[0], "Revisión de una pregunta correcta", None)["unchanged"] is True
    # student-facing note
    res = s("aml_attempt_result", aid)
    assert res["correction"]["original"]["passed"] is False and res["correction"]["items"][0]["reason"].startswith("Error confirmado")
    item = next(q for q in res["questions"] if q["position"] == pos)
    assert item["is_correct"] is True and item["corrected"]["reason"] and item["corrected"]["original_state"] == state
    assert "original" not in res["result"] and res["next_chapter"]["id"] == "CH2"
    assert sum(1 for q in res["questions"] if q.get("corrected")) == 1


def test_correction_that_does_not_reach_the_threshold_unlocks_nothing(db):
    s = Student(db)
    aid, wrong = run_positions(s, "CH1", lambda rows: [r[0] for r in rows[:5]])    # 10/15
    qid = qrow(db, aid, min(wrong))[0]
    out = admin(db, "aml_admin_correct_result", aid, qid, "Pregunta con errata confirmada", None)
    assert out["passed"] is False and out["unlocked"] == [] and out["classification"] == "Necesita repasar"
    assert db.execute("select status from aml.exam_attempts where id=%s", (aid,)).fetchone()[0] == "failed"
    assert db.execute("select passed_at from aml.student_progress where user_id=%s and chapter_id='CH1'", (s.uid,)).fetchone()[0] is None
    assert "CH2" not in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]


def test_correction_respects_the_current_chapter_rule(db):
    s = Student(db)
    s.pass_chapter("CH1")
    # CH2: 27 current + 3 previous. 6 current wrong + 1 previous wrong = 23/30; crediting the previous one gives 24/30 = 80 %
    # overall but the current chapter stays at 21/27 = 77.8 % -> still not passed, CH3 stays locked
    def pick(rows):
        cur = [r[0] for r in rows if r[1]][:6]
        prev = [r[0] for r in rows if not r[1]][:1]
        return cur + prev
    aid, wrong = run_positions(s, "CH2", pick)
    prev_pos = next(p for p in wrong if not qrow(db, aid, p)[5])
    out = admin(db, "aml_admin_correct_result", aid, qrow(db, aid, prev_pos)[0], "Error confirmado en pregunta de repaso", None)
    res = db.execute("select correct, current_correct, previous_correct, passed from aml.exam_results where attempt_id=%s", (aid,)).fetchone()
    assert res == (24, 21, 3, False) and out["passed"] is False and out["unlocked"] == []
    assert "CH3" not in [c["id"] for c in s("aml_dashboard")["chapters"] if c["unlocked"]]


def test_correction_never_unlocks_final_without_all_modules(db):
    s = Student(db)
    s.pass_chapter("CH1")
    db.execute("insert into aml.student_progress (user_id, chapter_id, unlocked_at) values (%s, 'COMP', now())", (s.uid,))   # manual unlock
    aid, wrong = run_positions(s, "COMP", lambda rows: [r[0] for r in rows if not r[1]][:4])   # 11/15, all current correct
    out = admin(db, "aml_admin_correct_result", aid, qrow(db, aid, min(wrong))[0], "Error confirmado en la pregunta de repaso", None)
    assert out["passed"] is True and out["unlocked"] == []                    # COMP passed, but only 2 of 9 modules
    unlocked = db.execute("select aml._unlocked(%s)", (s.uid,)).fetchone()[0]
    assert "FINAL" not in unlocked
    assert db.execute("select count(*) from aml.student_progress where user_id=%s and chapter_id='FINAL'", (s.uid,)).fetchone()[0] == 0
    with pytest.raises(AmlError) as e:
        s("aml_start_exam", "FINAL", False)
    assert e.value.code == "AML_LOCKED"


def test_correction_unlocks_final_when_all_modules_passed(db):
    s = Student(db)
    for ch in ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8"]:
        s.pass_chapter(ch)
    aid, wrong = run_positions(s, "COMP", lambda rows: [r[0] for r in rows if not r[1]][:4])
    assert "FINAL" not in db.execute("select aml._unlocked(%s)", (s.uid,)).fetchone()[0]
    out = admin(db, "aml_admin_correct_result", aid, qrow(db, aid, min(wrong))[0], "Error confirmado en la pregunta de repaso", None)
    assert out["passed"] is True and out["unlocked"] == ["FINAL"]
    assert db.execute("select unlocked_at is not null from aml.student_progress where user_id=%s and chapter_id='FINAL'", (s.uid,)).fetchone()[0]


def test_correction_never_lowers_or_revokes(db):
    s = Student(db)
    s.pass_chapter("CH1")                                                    # 100 %, CH2 unlocked
    p0 = db.execute("select passed_at, best_pct, best_attempt_id from aml.student_progress where user_id=%s and chapter_id='CH1'", (s.uid,)).fetchone()
    aid, wrong = run_positions(s, "CH1", lambda rows: [r[0] for r in rows[:8]])      # later 7/15
    out = admin(db, "aml_admin_correct_result", aid, qrow(db, aid, min(wrong))[0], "Error confirmado en esta pregunta", None)
    assert out["passed"] is False and float(out["pct"]) > float(out["pct_before"])
    p1 = db.execute("select passed_at, best_pct, best_attempt_id, last_pct from aml.student_progress where user_id=%s and chapter_id='CH1'", (s.uid,)).fetchone()
    assert p1[:3] == p0 and float(p1[3]) == float(out["pct"])               # best and first pass kept; last = corrected latest
    assert "CH2" in db.execute("select aml._unlocked(%s)", (s.uid,)).fetchone()[0]


def test_correction_by_confirmed_report_and_concurrency(db):
    s = Student(db)
    aid, wrong = run_positions(s, "CH1", lambda rows: [r[0] for r in rows[:4]])
    pos = min(wrong)
    qid, ver = qrow(db, aid, pos)[:2]
    s("aml_report_question", aid, qid, "Hay dos respuestas correctas")
    rep = db.execute("select id from aml.question_reports where attempt_id=%s and question_id=%s", (aid, qid)).fetchone()[0]
    with pytest.raises(AmlError) as e:                                     # not confirmed yet
        admin(db, "aml_admin_affected_attempts", None, rep, None)
    assert e.value.code == "AML_BAD_REQUEST"
    with pytest.raises(AmlError) as e:
        admin(db, "aml_admin_correct_result", aid, qid, "Error confirmado por administración", rep)
    assert e.value.code == "AML_BAD_REQUEST"
    admin(db, "aml_admin_update_report", rep, "confirmed_error", "test")
    try:
        cands = [c for c in admin(db, "aml_admin_correction_candidates") if c["report_id"] == rep]
        assert cands and cands[0]["affected"] >= 1
        aff = admin(db, "aml_admin_affected_attempts", None, rep, None)
        assert aff["version"] == ver and any(x["attempt_id"] == aid and x["status"] == "affected" for x in aff["attempts"])
        other_q = qrow(db, aid, next(p for p in wrong if qrow(db, aid, p)[0] != qid))[0]
        with pytest.raises(AmlError) as e:                                 # report of another question
            admin(db, "aml_admin_correct_result", aid, other_q, "Error confirmado por administración", rep)
        assert e.value.code == "AML_BAD_REQUEST"
        out = []
        def tab(i):
            c = psycopg.connect(DSN_ADMIN + f" dbname={DB}", autocommit=True)
            try:
                out.append(call(db, db.admin_id, "aml_admin_correct_result", aid, qid, "Error confirmado por administración", rep, conn_override=c))
            except AmlError as e:
                out.append({"err": e.code})
            finally:
                c.close()
        ts = [threading.Thread(target=tab, args=(i,)) for i in range(4)]
        [t.start() for t in ts]; [t.join() for t in ts]
        assert sum(1 for o in out if o.get("correction_id") and not o.get("duplicate")) == 1, out
        assert sum(1 for o in out if o.get("duplicate")) == 3, out
        assert db.execute("select count(*), max(report_id) from aml.result_corrections where attempt_id=%s", (aid,)).fetchone() == (1, rep)
        assert db.execute("select correct from aml.exam_results where attempt_id=%s", (aid,)).fetchone()[0] == 12
        aff = admin(db, "aml_admin_affected_attempts", None, rep, None)
        assert next(x for x in aff["attempts"] if x["attempt_id"] == aid)["status"] == "corrected"
        assert admin(db, "aml_admin_correction_history", None, qid)[0]["report_id"] == rep
    finally:
        db.execute("update aml.questions set active=true, disabled_reason=null where id=%s", (qid,))


def test_mastery_replay_reproduces_stored_state(db):
    """The replay used by corrections must rebuild exactly what _record_answer stored, across exams, practice answers,
    practice timeouts, an abandoned exam and an abandoned practice session (whose open question was never recorded)."""
    s = Student(db)
    s.run_exam("CH1", n_wrong=5)
    st = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"]}), 6, True, True)
    pid = st["id"]
    for p in range(4):
        s("aml_reveal_question", pid)
        if p == 1:
            age(db, pid, p, 10_000); s("aml_get_attempt", pid)                 # recorded timeout
        else:
            s("aml_submit_answer", pid, p, Jsonb(s.answer_for(pid, p, p != 2)), f"req-rp-{pid}-{p}")
    s("aml_reveal_question", pid)
    s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"]}), 3, False, True)   # abandons pid with a revealed question
    st = s("aml_start_exam", "CH1", False)
    s("aml_reveal_question", st["id"])
    s("aml_submit_answer", st["id"], 0, Jsonb(s.answer_for(st["id"], 0, False)), "req-rp-ab-0001")
    s("aml_reveal_question", st["id"])
    s("aml_abandon", st["id"])
    s.run_exam("CH1", n_wrong=2)
    bad = db.execute("""select concept_id from aml.student_concept_mastery m where user_id=%s
                        and aml._mastery_fp(m) <> aml._mastery_fp(aml._replay_concept(%s, concept_id))""", (s.uid, s.uid)).fetchall()
    assert bad == []
    badq = db.execute("""select question_id from aml.student_question_history h where user_id=%s
                         and aml._history_fp(h) <> aml._history_fp(aml._replay_question(%s, question_id))""", (s.uid, s.uid)).fetchall()
    assert badq == []
    assert db.execute("select count(*) from aml.student_concept_mastery where user_id=%s", (s.uid,)).fetchone()[0] > 10


def test_correction_falls_back_to_incremental_when_history_is_not_reconstructible(db):
    s = Student(db)
    aid, wrong = run_positions(s, "CH1", lambda rows: [r[0] for r in rows[:6]])
    pos = min(wrong)
    qid, ver, state = qrow(db, aid, pos)[:3]
    concept = db.execute("select concept_id from aml.question_versions where question_id=%s and version=%s", (qid, ver)).fetchone()[0]
    # simulate pre-existing evidence that is not in the attempt rows (e.g. data imported before the event history existed)
    db.execute("update aml.student_concept_mastery set exposures = exposures + 3, incorrect = incorrect + 3 where user_id=%s and concept_id=%s", (s.uid, concept))
    m0 = db.execute("select exposures, correct, incorrect, timeouts, ewma, mastery from aml.student_concept_mastery where user_id=%s and concept_id=%s", (s.uid, concept)).fetchone()
    out = admin(db, "aml_admin_correct_result", aid, qid, "Error confirmado en el enunciado", None)
    assert out["mastery_method"] == "incremental"
    m1 = db.execute("select exposures, correct, incorrect, timeouts, ewma, mastery from aml.student_concept_mastery where user_id=%s and concept_id=%s", (s.uid, concept)).fetchone()
    assert m1[0] == m0[0] and m1[1] == m0[1] + 1                                    # exposures unchanged, one more correct
    assert (m1[2], m1[3]) == ((m0[2] - 1, m0[3]) if state == "answered" else (m0[2], m0[3] - 1))
    assert m1[4] > m0[4] and m1[5] >= m0[5]
    mast = db.execute("select mastery from aml.result_corrections where attempt_id=%s", (aid,)).fetchone()[0]
    assert mast["method"] == "incremental" and mast["before"]["correct"] == m0[1] and mast["after"]["correct"] == m0[1] + 1
