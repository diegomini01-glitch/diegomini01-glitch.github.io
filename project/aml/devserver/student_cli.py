"""Student command-line client for the exam-testing agent. Talks ONLY to the student HTTP API of the local dev server
(the same calls the browser makes), so it can never see answer keys before an attempt is finished.

  python3 student_cli.py --user EMAIL:PASSWORD start CH1            # start or resume the chapter exam
  python3 student_cli.py --user ... reveal ATTEMPT_ID                 # show the current question (starts its timer)
  python3 student_cli.py --user ... answer ATTEMPT_ID POS '{"selected":["b"]}'
  python3 student_cli.py --user ... finish ATTEMPT_ID
  python3 student_cli.py --user ... result ATTEMPT_ID                 # corrections (only after finishing)
  python3 student_cli.py --user ... dashboard | state ATTEMPT_ID | pause ATTEMPT_ID
"""
import argparse, json, sys, uuid, urllib.request

API = "http://127.0.0.1:54321"


def http(method, path, body=None, token=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        return {"http_error": e.code, **json.loads(e.read() or b"{}")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", required=True)
    ap.add_argument("cmd"); ap.add_argument("args", nargs="*")
    a = ap.parse_args()
    email, pw = a.user.split(":", 1)
    tok = http("POST", "/auth/v1/token?grant_type=password", {"email": email, "password": pw}).get("access_token")
    if not tok: sys.exit("login failed")
    rpc = lambda fn, **kw: http("POST", f"/rest/v1/rpc/{fn}", kw, tok)
    c, x = a.cmd, a.args
    if c == "start": out = rpc("aml_start_exam", p_chapter=x[0], p_restart=len(x) > 1 and x[1] == "restart")
    elif c == "state": out = rpc("aml_get_attempt", p_attempt=x[0])
    elif c == "reveal": out = rpc("aml_reveal_question", p_attempt=x[0])
    elif c == "answer": out = rpc("aml_submit_answer", p_attempt=x[0], p_position=int(x[1]), p_answer=json.loads(x[2]), p_request_id=str(uuid.uuid4()))
    elif c == "pause": out = rpc("aml_pause", p_attempt=x[0])
    elif c == "finish": out = rpc("aml_finish", p_attempt=x[0])
    elif c == "result": out = rpc("aml_attempt_result", p_attempt=x[0])
    elif c == "dashboard": out = rpc("aml_dashboard")
    else: sys.exit("unknown command")
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
