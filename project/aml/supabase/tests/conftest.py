"""Test harness: fresh local Postgres DB with the Supabase stub + all migrations + the synthetic bank.
Students call the public API exactly like the browser: role `authenticated` with a JWT `sub`."""
import os, glob, json, uuid, datetime
import psycopg, pytest
from psycopg.types.json import Jsonb

HERE = os.path.dirname(__file__)
SUPA = os.path.abspath(os.path.join(HERE, ".."))
DSN_ADMIN = os.environ.get("AML_TEST_DSN", "host=localhost user=tester password=tester")
DB = "aml_pytest"


def _apply(conn, path):
    with open(path) as f:
        conn.execute(f.read())


@pytest.fixture(scope="session")
def db():
    with psycopg.connect(DSN_ADMIN + " dbname=postgres", autocommit=True) as c:
        c.execute(f"drop database if exists {DB} with (force)")
        c.execute(f"create database {DB}")
    conn = psycopg.connect(DSN_ADMIN + f" dbname={DB}", autocommit=True)
    _apply(conn, os.path.join(SUPA, "test/00_supabase_stub.sql"))
    for m in sorted(glob.glob(os.path.join(SUPA, "migrations/0*.sql"))):
        _apply(conn, m)
    import synthetic_bank
    admin = new_user(conn, "admin@test.local")
    conn.execute("update aml.allowed_users set role = 'admin' where email = 'admin@test.local'")
    res = call(conn, admin, "aml_admin_import", Jsonb(synthetic_bank.payload()))
    assert res["conflicts"] == [], res
    conn.admin_id = admin
    yield conn
    conn.close()


def new_user(conn, email=None):
    uid = str(uuid.uuid4())
    email = (email or f"{uid}@test.local").lower()
    conn.execute("insert into auth.users (id, email) values (%s, %s)", (uid, email))
    conn.execute("insert into aml.allowed_users (email) values (%s) on conflict do nothing", (email,))
    conn.execute("insert into aml.student_settings (user_id, is_test_user) values (%s, true) on conflict do nothing", (uid,))
    return uid


class AmlError(Exception):
    def __init__(self, code, raw):
        super().__init__(code); self.code = code; self.raw = raw


def call(conn, uid, fn, *args, conn_override=None):
    """Call public.<fn>(*args) as an authenticated user, in its own transaction."""
    c = conn_override or conn
    placeholders = ", ".join(["%s"] * len(args))
    try:
        with c.transaction():
            c.execute("set local role authenticated")
            c.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or "",))
            row = c.execute(f"select public.{fn}({placeholders})", args).fetchone()
            return row[0]
    except psycopg.errors.RaiseException as e:
        msg = str(e).split("\n")[0]
        raise AmlError(msg.strip(), e) from None


class Student:
    def __init__(self, db, uid=None):
        self.db = db
        self.uid = uid or new_user(db)

    def __call__(self, fn, *args, **kw):
        return call(self.db, self.uid, fn, *args, **kw)

    # ---- helpers using privileged access (tests only; the exam-testing agent never does this)
    def key(self, attempt_id, position):
        return self.db.execute("""select qv.qtype, qv.correct, qv.content from aml.exam_attempt_questions q
            join aml.question_versions qv using (question_id, version) where attempt_id = %s and position = %s""",
                               (attempt_id, position)).fetchone()

    def real_answer_for(self, attempt_id, position, right=True):
        """Answer expressed in the REAL (stored) option ids."""
        qtype, correct, content = self.key(attempt_id, position)
        if qtype in ("single", "multi", "truefalse"):
            ids = [o["id"] for o in content["options"]]
            sel = correct if right else [next(i for i in ids if i not in correct)]
            return {"selected": sel}
        if qtype == "matching":
            pairs = dict(correct["pairs"])
            if not right:
                ks = list(pairs); pairs[ks[0]], pairs[ks[1]] = pairs[ks[1]], pairs[ks[0]]
            return {"pairs": pairs}
        order = list(correct["order"])
        if not right: order[0], order[1] = order[1], order[0]
        return {"order": order}

    def to_opaque(self, attempt_id, position, answer):
        """Translates a real-id answer into the per-attempt opaque tokens the browser sees (015)."""
        return self.db.execute("""select aml._answer_map(qv.qtype, q.id_map, %s, false) from aml.exam_attempt_questions q
            join aml.question_versions qv using (question_id, version) where attempt_id = %s and position = %s""",
                               (Jsonb(answer), attempt_id, position)).fetchone()[0]

    def answer_for(self, attempt_id, position, right=True):
        """Answer as the browser would send it: opaque tokens."""
        return self.to_opaque(attempt_id, position, self.real_answer_for(attempt_id, position, right))

    def run_exam(self, chapter, n_wrong=0, wrong_positions=None, current_wrong=None, restart=False, finish=True):
        st = self("aml_start_exam", chapter, restart)
        aid = st["id"]
        total = st["total"]
        wrong = set(wrong_positions or range(n_wrong))
        if current_wrong is not None:   # make exactly `current_wrong` current-chapter questions wrong
            cur = [r[0] for r in self.db.execute("select position from aml.exam_attempt_questions where attempt_id=%s and is_current_chapter order by position", (aid,))]
            wrong = set(cur[:current_wrong])
        for p in range(total):
            s = self("aml_reveal_question", aid)
            assert s["current"]["position"] == p
            self("aml_submit_answer", aid, p, Jsonb(self.answer_for(aid, p, p not in wrong)), f"req-{aid}-{p}")
        return (self("aml_finish", aid), aid) if finish else (None, aid)

    def pass_chapter(self, chapter):
        r, aid = self.run_exam(chapter)
        assert r.get("ok"), r
        return aid


def age(db, attempt_id, position, seconds):
    """Simulate `seconds` elapsing for a revealed question by moving its server timestamps into the past."""
    db.execute("""update aml.exam_attempt_questions set revealed_at = revealed_at - make_interval(secs => %s),
                  deadline_at = deadline_at - make_interval(secs => %s) where attempt_id = %s and position = %s""",
               (seconds, seconds, attempt_id, position))


def contains_secret(obj):
    """True if a JSON payload contains answer-key or explanation fields."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("correct", "explanation", "option_explanations", "source_excerpt", "is_correct", "partial"):
                if v is not None:
                    return True
            if contains_secret(v):
                return True
    elif isinstance(obj, list):
        return any(contains_secret(x) for x in obj)
    return False
