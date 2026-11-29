"""Creates a fresh local database for browser E2E tests: Supabase stub + migrations + synthetic TEST bank."""
import glob, json, os, sys, psycopg
from psycopg.types.json import Jsonb
HERE = os.path.dirname(os.path.abspath(__file__)); SUPA = os.path.join(HERE, "..", "supabase")
sys.path.insert(0, os.path.join(SUPA, "tests"))
DSN = "host=localhost user=tester password=tester"
name = sys.argv[1] if len(sys.argv) > 1 else "aml_e2e"
REAL = sys.argv[2] if len(sys.argv) > 2 else None   # optional: path to a real bank-import.json (private) instead of the synthetic bank
with psycopg.connect(DSN + " dbname=postgres", autocommit=True) as c:
    c.execute(f"drop database if exists {name} with (force)"); c.execute(f"create database {name}")
with psycopg.connect(DSN + f" dbname={name}", autocommit=True) as c:
    c.execute(open(os.path.join(SUPA, "test/00_supabase_stub.sql")).read())
    for m in sorted(glob.glob(os.path.join(SUPA, "migrations/0*.sql"))): c.execute(open(m).read())
    import synthetic_bank
    c.execute("insert into auth.users values ('00000000-0000-0000-0000-00000000a0a0','admin@test.local')")
    c.execute("insert into aml.allowed_users (email, role) values ('admin@test.local', 'admin')")
    with c.transaction():
        c.execute("set local role authenticated"); c.execute("select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a0a0', true)")
        payload = json.load(open(REAL)) if REAL else synthetic_bank.payload()
        r = c.execute("select public.aml_admin_import(%s)", (Jsonb(payload),)).fetchone()[0]
    print(name, "ready:", r["questions_written"], "questions")
