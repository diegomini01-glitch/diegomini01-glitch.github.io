"""Migration 019 (bug OPQA-B1): practice sessions with an empty or small candidate pool.
An empty pool is a business situation (clear AML_NO_MISTAKES / AML_NO_QUESTIONS error, nothing written, no engine error);
a pool smaller than the requested size yields a shorter session; aml_practice_availability exposes the state up front."""
import psycopg, pytest
from psycopg.types.json import Jsonb
from conftest import Student, AmlError, call


def engine_errors(db, uid):
    return db.execute("select count(*) from aml.engine_errors where user_id = %s", (uid,)).fetchone()[0]


def attempts(db, uid, mode=None):
    return db.execute("select count(*) from aml.exam_attempts where user_id = %s and (%s::text is null or mode = %s)",
                      (uid, mode, mode)).fetchone()[0]


def avail(s, mode, filters=None):
    return s("aml_practice_availability", mode, Jsonb(filters or {}))


def test_no_mistakes_is_a_business_error_without_engine_error(db):
    s = Student(db)
    a = avail(s, "mistakes")
    assert a["questions"] == 0 and a["max_session"] == 0 and a["failed_concepts"] == 0 and a["chapters"] == []
    assert avail(s, "review")["questions"] > 0
    for n in (None, 12, 40):
        with pytest.raises(AmlError) as e:
            s("aml_start_practice", "mistakes", Jsonb({}), n, False, True)
        assert e.value.code == "AML_NO_MISTAKES"
    assert engine_errors(db, s.uid) == 0 and attempts(db, s.uid) == 0


def test_no_mistakes_after_a_perfect_exam_and_open_sessions_are_kept(db):
    s = Student(db)
    s.pass_chapter("CH1")                                   # every answer right: still nothing to review
    rv = s("aml_start_practice", "review", Jsonb({}), 5, False, True)
    mk_open = s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"]}), 3, False, True)
    assert avail(s, "mistakes")["questions"] == 0
    with pytest.raises(AmlError) as e:
        s("aml_start_practice", "mistakes", Jsonb({}), 12, False, True)
    assert e.value.code == "AML_NO_MISTAKES"
    status = {r[0]: r[1] for r in db.execute("select id::text, status from aml.exam_attempts where user_id=%s", (s.uid,))}
    assert status[rv["id"]] == "not_started" and status[mk_open["id"]] == "not_started"
    assert engine_errors(db, s.uid) == 0


def test_few_mistakes_give_a_shorter_session(db):
    s = Student(db)
    s.run_exam("CH1", n_wrong=1)                            # exactly one failed concept
    a = avail(s, "mistakes")
    assert a["failed_concepts"] == 1 and a["concepts"] == 1
    assert 0 < a["max_session"] <= a["questions"] < 40, a
    r = s("aml_start_practice", "mistakes", Jsonb({}), 40, False, True)
    assert "error" not in r, r
    assert r["requested"] == 40 and r["short"] is True and 1 <= r["total"] <= a["max_session"]
    got = db.execute("select distinct qv.concept_id from aml.exam_attempt_questions q join aml.question_versions qv "
                     "using (question_id, version) where attempt_id=%s", (r["id"],)).fetchall()
    failed = db.execute("select concept_id from aml.student_concept_mastery where user_id=%s and incorrect+timeouts>0",
                        (s.uid,)).fetchall()
    assert got == failed
    assert engine_errors(db, s.uid) == 0
    # a normal-sized request that fits is not flagged as short
    small = s("aml_start_practice", "mistakes", Jsonb({}), 1, False, True)
    assert small["total"] == 1 and small["short"] is False and small["requested"] == 1


def test_practice_filters_empty_and_short(db):
    s = Student(db)
    # a locked chapter only: nothing available, clear message, nothing written
    assert avail(s, "practice", {"chapters": ["CH9"]})["questions"] == 0
    for f in ({"chapters": ["CH9"]}, {"chapters": ["CH1"], "articles": ["no-existe"]}, {"chapters": ["CH1"], "topics": []}):
        with pytest.raises(AmlError) as e:
            s("aml_start_practice", "practice", Jsonb(f), 12, False, True)
        assert e.value.code == "AML_NO_QUESTIONS", f
    # restrictive but non-empty filters: everything available, as a shorter session
    f = {"chapters": ["CH1"], "difficulties": [5], "types": ["single"]}
    a = avail(s, "practice", f)
    assert 0 < a["max_session"] < 40, a
    r = s("aml_start_practice", "practice", Jsonb(f), 40, True, False)
    assert "error" not in r and r["short"] is True and r["requested"] == 40 and 1 <= r["total"] <= a["max_session"]
    rows = db.execute("select qv.difficulty, qv.qtype, qv.chapter_id from aml.exam_attempt_questions q join aml.question_versions qv "
                      "using (question_id, version) where attempt_id=%s", (r["id"],)).fetchall()
    assert rows and all(d == 5 and t == "single" and c == "CH1" for d, t, c in rows)
    assert engine_errors(db, s.uid) == 0


def test_review_with_restrictive_filters_empty_and_short(db):
    s = Student(db)
    with pytest.raises(AmlError) as e:
        s("aml_start_practice", "review", Jsonb({"chapters": ["CH2"]}), 12, False, True)    # CH2 still locked
    assert e.value.code == "AML_NO_QUESTIONS"
    topic = db.execute("select topic_id from aml.servable_questions where chapter_id='CH1' group by topic_id "
                       "order by count(*), topic_id limit 1").fetchone()[0]
    a = avail(s, "review", {"topics": [topic]})
    assert 0 < a["max_session"] < 20
    r = s("aml_start_practice", "review", Jsonb({"topics": [topic]}), 20, False, True)
    assert r["short"] is True and 1 <= r["total"] <= a["max_session"]
    assert engine_errors(db, s.uid) == 0


def test_pool_count_matches_the_generator(db):
    """The availability count uses the same predicate as aml._generate: for each filter set the number of candidates is equal."""
    s = Student(db)
    s.run_exam("CH1", n_wrong=5)
    for mode, f in (("mistakes", {}), ("review", {}), ("practice", {"chapters": ["CH1", "CH2"], "difficulties": [1, 2]}),
                    ("practice", {"types": ["truefalse"], "kinds": ["theory"]}),
                    ("practice", {"types": ["truefalse"]}), ("mistakes", {"chapters": ["CH2"]})):
        with db.transaction():
            gen = db.execute("select aml._generate(%s, coalesce(%s, 'FINAL'), %s, 1, 40, %s)",
                             (s.uid, (f.get("chapters") or [None])[0] if len(f.get("chapters") or []) == 1 else None, mode, Jsonb(f))).fetchone()[0]
            n_cand = db.execute("select count(*) from _aml_cand").fetchone()[0]
            fams = db.execute("select count(distinct family_id) from _aml_cand").fetchone()[0]
        a = avail(s, mode, f)
        assert (a["questions"], a["max_session"]) == (n_cand, fams), (mode, f, a)
        assert (0 < len(gen["items"]) <= min(40, fams)) if fams else gen["items"] == [], (mode, f)


def test_availability_rpc_security(db):
    s = Student(db)
    sec, cfg = db.execute("select prosecdef, proconfig from pg_proc where oid = 'public.aml_practice_availability(text, jsonb)'::regprocedure").fetchone()
    assert sec is True and cfg == ["search_path=pg_catalog, pg_temp"]
    sec, cfg = db.execute("select prosecdef, proconfig from pg_proc where oid = 'public.aml_start_practice(text, jsonb, int, boolean, boolean)'::regprocedure").fetchone()
    assert sec is True and cfg == ["search_path=pg_catalog, pg_temp"]
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with db.transaction():
            db.execute("set local role anon")
            db.execute("select public.aml_practice_availability('mistakes', '{}'::jsonb)")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):     # internal helper not callable by students
        with db.transaction():
            db.execute("set local role authenticated")
            db.execute("select aml._practice_pool(gen_random_uuid(), 'mistakes', '{}'::jsonb)")
    with pytest.raises(AmlError) as e:
        call(db, None, "aml_practice_availability", "mistakes", Jsonb({}))
    assert e.value.code == "AML_AUTH"
    for bad in (("exam", Jsonb({})), (None, Jsonb({})), ("review", Jsonb([]))):
        with pytest.raises(AmlError) as e:
            s("aml_practice_availability", *bad)
        assert e.value.code == "AML_BAD_REQUEST"
    # the answer contains only counts, never question ids or keys
    a = avail(s, "review")
    assert set(a) == {"mode", "questions", "max_session", "concepts", "chapters", "failed_concepts", "default_questions", "max_questions"}
