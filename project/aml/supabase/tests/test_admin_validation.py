"""Migration 020 (operational audit 2026-12-02): administration input validation (B-08 thresholds, B-09 time factor),
the confirmed-error reactivation policy (B-21) and the practice-generation checks behind B-03 (019): user-caused empty
selections, including locked chapters, are business errors and never engine errors."""
import os
from decimal import Decimal
import psycopg, pytest
from psycopg.types.json import Jsonb
from conftest import Student, AmlError, call, new_user, SUPA

ADMIN_FUNCS = ["public.aml_admin_set_chapter_thresholds(text, int, int)", "public.aml_admin_set_student(text, numeric, boolean)",
               "public.aml_admin_set_question_active(text, boolean, text)"]


def admin(db, fn, *args):
    return call(db, db.admin_id, fn, *args)


def code_of(db, fn, *args, uid=None):
    with pytest.raises(AmlError) as e:
        call(db, uid or db.admin_id, fn, *args)
    return e.value.code


def engine_errors(db, uid):
    return db.execute("select count(*) from aml.engine_errors where user_id = %s", (uid,)).fetchone()[0]


# ------------------------------------------------------------------------------------------------ B-08 thresholds
def test_thresholds_validated_on_the_server(db):
    before = db.execute("select pass_total_pct, pass_chapter_pct from aml.chapters where id = 'CH2'").fetchone()
    try:
        for total, chap in [(200, 80), (0, 0), (80, 101), (-5, 80), (None, 80), (80, None)]:
            assert code_of(db, "aml_admin_set_chapter_thresholds", "CH2", total, chap) == "AML_BAD_THRESHOLD", (total, chap)
            assert db.execute("select pass_total_pct, pass_chapter_pct from aml.chapters where id = 'CH2'").fetchone() == before
        assert admin(db, "aml_admin_set_chapter_thresholds", "CH2", 85, 90)["ok"]
        assert db.execute("select pass_total_pct, pass_chapter_pct from aml.chapters where id = 'CH2'").fetchone() == (85, 90)
        assert admin(db, "aml_admin_set_chapter_thresholds", "CH2", 1, 100)["ok"]              # range limits accepted
        assert code_of(db, "aml_admin_set_chapter_thresholds", "NOPE", 80, 80) == "AML_NOT_FOUND"
        s = Student(db)
        assert code_of(db, "aml_admin_set_chapter_thresholds", "CH2", 50, 50, uid=s.uid) == "AML_FORBIDDEN"
    finally:
        db.execute("update aml.chapters set pass_total_pct = %s, pass_chapter_pct = %s where id = 'CH2'", before)


# ------------------------------------------------------------------------------------------------ B-09 time factor
def test_time_factor_validated_on_the_server(db):
    email = "factor-check@test.local"
    uid = new_user(db, email)
    D = lambda x: None if x is None else Decimal(str(x))   # numeric argument, as PostgREST passes JSON numbers
    factor = lambda: db.execute("select time_factor from aml.student_settings where user_id = %s", (uid,)).fetchone()[0]
    assert str(factor()) == "1.00"
    for bad in [5, 0.5, 0, -1, 3.01, 0.99, None]:
        assert code_of(db, "aml_admin_set_student", email, D(bad), True) == "AML_BAD_TIME_FACTOR", bad
        assert str(factor()) == "1.00"
    assert admin(db, "aml_admin_set_student", email, D(1.25), True)["time_factor"] == 1.25
    assert str(factor()) == "1.25"
    assert admin(db, "aml_admin_set_student", email, D(3), True)["ok"] and str(factor()) == "3.00"
    assert admin(db, "aml_admin_set_student", email, D(2.999), True)["ok"] and str(factor()) == "3.00"   # rounded like the column
    assert admin(db, "aml_admin_set_student", email, D(1), True)["ok"] and str(factor()) == "1.00"
    assert code_of(db, "aml_admin_set_student", "nobody@test.local", D(1.5), True) == "AML_NOT_FOUND"
    assert code_of(db, "aml_admin_set_student", email, D(1.5), True, uid=uid) == "AML_FORBIDDEN"


# ------------------------------------------------------------------------------------------------ B-21 confirmed errors
def _confirmed_question(db):
    s = Student(db)
    r, aid = s.run_exam("CH1")
    qid, ver = db.execute("select question_id, version from aml.exam_attempt_questions where attempt_id=%s and position=0", (aid,)).fetchone()
    s("aml_report_question", aid, qid, "La opción b también parece correcta (020)")
    rep = db.execute("select id from aml.question_reports where attempt_id=%s and question_id=%s", (aid, qid)).fetchone()[0]
    admin(db, "aml_admin_update_report", rep, "confirmed_error", "test 020")
    return qid, ver, rep


def _import_new_version(db, qid, ver):
    old = db.execute("select * from aml.question_versions where question_id=%s and version=%s", (qid, ver)).fetchone()
    cols = [d.name for d in db.execute("select * from aml.question_versions limit 0").description]
    row = dict(zip(cols, old)); row["version"] = ver + 1; row["stem"] = "[TEST 020] versión corregida y revalidada"
    for k in ("created_at", "updated_at", "qa_date"):
        row[k] = str(row[k]) if row[k] else None
    res = admin(db, "aml_admin_import", Jsonb({"questions": [row]}))
    assert res["questions_written"] == 1, res


def test_confirmed_error_blocks_reactivation_until_a_corrected_version(db):
    qid, ver, rep = _confirmed_question(db)
    active = lambda: db.execute("select active, disabled_reason from aml.questions where id=%s", (qid,)).fetchone()
    try:
        assert active()[0] is False and "Error confirmado" in active()[1]
        assert code_of(db, "aml_admin_set_question_active", qid, True, None) == "AML_CONFIRMED_ERROR"
        assert active()[0] is False                                    # nothing changed
        # deactivating again (other reason) is still allowed and keeps it out of circulation
        assert admin(db, "aml_admin_set_question_active", qid, False, "Revisión pendiente")["ok"]
        assert code_of(db, "aml_admin_set_question_active", qid, True, None) == "AML_CONFIRMED_ERROR"
        # importing a corrected, re-validated version makes it reactivatable; the new version is the one served
        _import_new_version(db, qid, ver)
        assert db.execute("select current_version from aml.questions where id=%s", (qid,)).fetchone()[0] == ver + 1
        assert active()[0] is False                                    # import alone does not reactivate it
        assert admin(db, "aml_admin_set_question_active", qid, True, None) == {"ok": True, "active": True}
        assert active() == (True, None)
        assert db.execute("select version from aml.servable_questions where question_id=%s", (qid,)).fetchone()[0] == ver + 1
        # the confirmed report still drives the audited result correction of the old version (017)
        assert any(c["report_id"] == rep for c in admin(db, "aml_admin_correction_candidates"))
    finally:
        db.execute("update aml.questions set active = true, disabled_reason = null where id = %s", (qid,))


def test_plain_deactivation_and_reactivation_unchanged(db):
    qid = db.execute("""select q.id from aml.questions q where q.active and q.chapter_id = 'CH3'
                        and not exists (select 1 from aml.question_reports r where r.question_id = q.id and r.status = 'confirmed_error')
                        order by q.id limit 1""").fetchone()[0]
    try:
        assert code_of(db, "aml_admin_set_question_active", qid, False, "x") == "AML_BAD_REQUEST"      # reason required
        assert admin(db, "aml_admin_set_question_active", qid, False, "Redacción ambigua")["ok"]
        assert db.execute("select active, disabled_reason from aml.questions where id=%s", (qid,)).fetchone() == (False, "Redacción ambigua")
        assert admin(db, "aml_admin_set_question_active", qid, True, None)["ok"]
        assert db.execute("select active, disabled_reason from aml.questions where id=%s", (qid,)).fetchone() == (True, None)
        assert code_of(db, "aml_admin_set_question_active", "Q-NOPE-0001", True, None) == "AML_NOT_FOUND"
        assert code_of(db, "aml_admin_set_question_active", qid, None, None) == "AML_BAD_REQUEST"
        s = Student(db)
        assert code_of(db, "aml_admin_set_question_active", qid, False, "no autorizado", uid=s.uid) == "AML_FORBIDDEN"
    finally:
        db.execute("update aml.questions set active = true, disabled_reason = null where id = %s", (qid,))


# ------------------------------------------------------------------------------------------------ B-03 (019)
def test_locked_or_impossible_practice_is_not_an_engine_error(db):
    s = Student(db)                                                    # only Chapter I unlocked
    before = db.execute("select count(*) from aml.engine_errors").fetchone()[0]
    cases = [{"chapters": ["CH3"]}, {"chapters": ["FINAL"]}, {"chapters": ["CH2", "CH8"], "difficulties": [1]},
             {"chapters": ["CH1"], "articles": ["999"]}, {"chapters": ["CH1"], "topics": ["no-such-topic"]}]
    for f in cases:
        with pytest.raises(AmlError) as e:
            s("aml_start_practice", "practice", Jsonb(f), 40, False, True)
        assert e.value.code == "AML_NO_QUESTIONS", f
        assert s("aml_practice_availability", "practice", Jsonb(f))["questions"] == 0
    for mode in ("review", "mistakes"):
        with pytest.raises(AmlError) as e:
            s("aml_start_practice", mode, Jsonb({"chapters": ["CH3"]}), 12, False, True)
        assert e.value.code in ("AML_NO_QUESTIONS", "AML_NO_MISTAKES"), mode
    # the first impossible combination of real filters found in the bank (difficulty × type in Chapter I), if any
    combos = db.execute("""select d, t from generate_series(1, 5) d, unnest(array['single','multi','truefalse','matching','ordering']) t
                           where not exists (select 1 from aml.servable_questions s where s.chapter_id = 'CH1' and s.difficulty = d and s.qtype = t)
                           limit 1""").fetchall()
    for d, t in combos:
        with pytest.raises(AmlError) as e:
            s("aml_start_practice", "practice", Jsonb({"chapters": ["CH1"], "difficulties": [d], "types": [t]}), 40, False, True)
        assert e.value.code == "AML_NO_QUESTIONS"
    assert engine_errors(db, s.uid) == 0
    assert db.execute("select count(*) from aml.engine_errors").fetchone()[0] == before
    assert db.execute("select count(*) from aml.exam_attempts where user_id = %s", (s.uid,)).fetchone()[0] == 0


# ------------------------------------------------------------------------------------------------ security + rollback
def test_admin_functions_security(db):
    for sig in ADMIN_FUNCS:
        sec, cfg = db.execute("select prosecdef, proconfig from pg_proc where oid = %s::regprocedure", (sig,)).fetchone()
        assert sec is True and cfg == ["search_path=pg_catalog, pg_temp"], sig
        grants = db.execute("""select array_agg(r.rolname order by r.rolname) from pg_roles r
                               where has_function_privilege(r.oid, %s::regprocedure, 'execute') and r.rolname in ('anon','authenticated','public')""",
                            (sig,)).fetchone()[0]
        assert grants == ["authenticated"], (sig, grants)
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            with db.transaction():
                db.execute("set local role anon")
                db.execute(f"select {sig.split('(')[0]}(null, null, null)")
    with pytest.raises(AmlError) as e:                                  # no signed-in user
        call(db, None, "aml_admin_set_student", "x@test.local", Decimal("1.5"), True)
    assert e.value.code == "AML_AUTH"


def test_rollback_020_restores_008_and_reapply(db):
    email = "rollback-020@test.local"
    new_user(db, email)
    db.execute(open(os.path.join(SUPA, "rollback/020_down.sql")).read())
    try:
        with pytest.raises(psycopg.errors.CheckViolation):              # 008 behaviour: raw constraint violation
            call(db, db.admin_id, "aml_admin_set_student", email, 5, True)
    finally:
        db.execute(open(os.path.join(SUPA, "migrations/020_admin_validation.sql")).read())
    assert code_of(db, "aml_admin_set_student", email, 5, True) == "AML_BAD_TIME_FACTOR"
