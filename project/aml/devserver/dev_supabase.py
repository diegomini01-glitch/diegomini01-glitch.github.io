"""LOCAL DEVELOPMENT / E2E ONLY — a tiny Supabase-compatible endpoint for the browser client.

Implements just what blanqueo/ uses:
  POST /auth/v1/token?grant_type=password|refresh_token, GET/PUT /auth/v1/user, POST /auth/v1/logout, POST /auth/v1/recover
  POST /rest/v1/rpc/<function>   (named JSON args -> SELECT public.<function>(name => value, ...) as role `authenticated`)
Business logic is the real SQL from project/aml/supabase/migrations. Never expose this server publicly.

Usage: python3 dev_supabase.py --dsn "host=localhost user=tester password=tester dbname=aml_e2e" --port 54321
Users: create with --user email:password (repeatable); they are inserted into auth.users if missing.
"""
import argparse, base64, json, re, secrets, time, uuid
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import psycopg
from psycopg.types.json import Jsonb

ARGS = None
PASSWORDS = {}           # email -> password
NAMES = {}               # email -> full name (Google-style user_metadata for tests)
TOKENS = {}              # access token -> uid
REFRESH = {}             # refresh token -> uid
FN_RE = re.compile(r"^aml_[a-z_]+$")


def b64(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()


def db():
    return psycopg.connect(ARGS.dsn, autocommit=True)


def user_obj(uid, email):
    meta = {"full_name": NAMES[email], "name": NAMES[email]} if email in NAMES else {}
    return {"id": uid, "aud": "authenticated", "role": "authenticated", "email": email, "app_metadata": {"provider": "email"},
            "user_metadata": meta, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z"}


def session_for(uid, email):
    exp = int(time.time()) + 3600
    tok = ".".join([b64({"alg": "HS256", "typ": "JWT"}), b64({"sub": uid, "email": email, "role": "authenticated", "aud": "authenticated", "exp": exp}),
                    secrets.token_urlsafe(16)])
    rt = secrets.token_urlsafe(24)
    TOKENS[tok] = uid; REFRESH[rt] = uid
    return {"access_token": tok, "token_type": "bearer", "expires_in": 3600, "expires_at": exp, "refresh_token": rt, "user": user_obj(uid, email)}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        if ARGS.verbose: super().log_message(*a)

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin") or "*")
        self.send_header("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, x-retry-count")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Expose-Headers", "content-range, x-supabase-api-version")

    def reply(self, status, body=None):
        data = b"" if body is None else json.dumps(body, default=str).encode()
        self.send_response(status); self.cors()
        if body is not None: self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.send_header("Content-Length", "0"); self.end_headers()

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        return json.loads(raw or b"{}")

    def uid(self):
        auth = self.headers.get("Authorization", "")
        return TOKENS.get(auth.split(" ", 1)[-1]) if auth.startswith("Bearer ") else None

    def do_GET(self):
        p = urlparse(self.path)
        if p.path == "/auth/v1/user":
            uid = self.uid()
            if not uid: return self.reply(401, {"code": 401, "msg": "invalid JWT"})
            with db() as c:
                email = c.execute("select email from auth.users where id=%s", (uid,)).fetchone()[0]
            return self.reply(200, user_obj(uid, email))
        if p.path == "/auth/v1/settings":
            return self.reply(200, {"external": {"email": True}, "disable_signup": True})
        self.reply(404, {"message": "not found"})

    def do_PUT(self):
        p = urlparse(self.path)
        if p.path == "/auth/v1/user":
            uid = self.uid(); b = self.body()
            if not uid: return self.reply(401, {"msg": "invalid JWT"})
            with db() as c:
                email = c.execute("select email from auth.users where id=%s", (uid,)).fetchone()[0]
            if b.get("password"): PASSWORDS[email] = b["password"]
            return self.reply(200, user_obj(uid, email))
        self.reply(404, {"message": "not found"})

    def do_POST(self):
        p = urlparse(self.path); q = parse_qs(p.query)
        if p.path == "/auth/v1/token":
            b = self.body(); gt = q.get("grant_type", [""])[0]
            if gt == "password":
                email = (b.get("email") or "").lower()
                if PASSWORDS.get(email) != b.get("password"):
                    return self.reply(400, {"error": "invalid_grant", "error_description": "Invalid login credentials", "code": "invalid_credentials", "msg": "Invalid login credentials"})
                with db() as c:
                    uid = str(c.execute("select id from auth.users where lower(email)=%s", (email,)).fetchone()[0])
                return self.reply(200, session_for(uid, email))
            if gt == "refresh_token":
                uid = REFRESH.pop(b.get("refresh_token"), None)
                if not uid: return self.reply(400, {"error": "invalid_grant", "msg": "Invalid Refresh Token"})
                with db() as c:
                    email = c.execute("select email from auth.users where id=%s", (uid,)).fetchone()[0]
                return self.reply(200, session_for(uid, email))
            return self.reply(400, {"msg": "unsupported grant"})
        if p.path == "/auth/v1/logout":
            auth = self.headers.get("Authorization", "")
            TOKENS.pop(auth.split(" ", 1)[-1], None)
            return self.reply(204)
        if p.path == "/auth/v1/recover":
            return self.reply(200, {})
        m = re.match(r"^/rest/v1/rpc/([a-z_]+)$", p.path)
        if m:
            fn = m.group(1)
            if not FN_RE.match(fn): return self.reply(404, {"code": "PGRST202", "message": "function not found"})
            uid = self.uid()
            # like PostgREST: a bearer token that is neither the anon key nor a valid session token is rejected with 401
            bearer = self.headers.get("Authorization", "").split(" ", 1)[-1]
            if not uid and bearer and bearer != self.headers.get("apikey", ""):
                return self.reply(401, {"code": "PGRST301", "message": "JWSError JWSInvalidSignature", "details": None, "hint": None})
            if ARGS.latency: time.sleep(ARGS.latency / 1000)
            b = self.body()
            names, vals = [], []
            for k, v in b.items():
                if not re.match(r"^p_[a-z_]+$", k): return self.reply(400, {"code": "PGRST100", "message": "bad arg"})
                names.append(f"{k} => %s"); vals.append(Jsonb(v) if isinstance(v, (dict, list)) else v)
            try:
                with db() as c, c.transaction():
                    c.execute("set local role authenticated")
                    c.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or "",))
                    row = c.execute(f"select public.{fn}({', '.join(names)})", vals).fetchone()
                return self.reply(200, row[0])
            except psycopg.errors.RaiseException as e:
                d = e.diag
                return self.reply(400, {"code": d.sqlstate, "message": d.message_primary, "details": d.message_detail, "hint": d.message_hint})
            except psycopg.Error as e:
                d = e.diag
                return self.reply(400 if d.sqlstate and d.sqlstate.startswith("42") else 500,
                                  {"code": d.sqlstate, "message": d.message_primary, "details": None, "hint": None})
        self.reply(404, {"message": "not found"})


def main():
    global ARGS
    ap = argparse.ArgumentParser()
    ap.add_argument("--dsn", required=True); ap.add_argument("--port", type=int, default=54321)
    ap.add_argument("--user", action="append", default=[]); ap.add_argument("--admin", action="append", default=[])
    ap.add_argument("--latency", type=int, default=0); ap.add_argument("--verbose", action="store_true")
    ARGS = ap.parse_args()
    with db() as c:
        for spec in ARGS.user:
            parts = spec.lstrip("!").split(":")   # email:password[:Full Name]; "!" prefix = not allowlisted
            email, pw = parts[0].lower(), parts[1]; PASSWORDS[email] = pw
            if len(parts) > 2: NAMES[email] = parts[2]
            if not c.execute("select 1 from auth.users where lower(email)=%s", (email,)).fetchone():
                c.execute("insert into auth.users (id, email) values (%s, %s)", (str(uuid.uuid4()), email))
            if not spec.startswith("!"):
                c.execute("insert into aml.allowed_users (email) values (%s) on conflict do nothing", (email,))
        for email in ARGS.admin:
            c.execute("insert into aml.allowed_users (email, role) values (%s, 'admin') on conflict (email) do update set role = 'admin'", (email.lower(),))
    print(f"dev supabase on http://127.0.0.1:{ARGS.port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", ARGS.port), H).serve_forever()


if __name__ == "__main__":
    main()
