"""Import the private bank into the Supabase project through the Management API (owner-only aml._import).
Needs the Supabase access token injected by the environment proxy for api.supabase.com (never stored in code).
Usage: python3 -I project/aml/tools/import_supabase.py PROJECT_REF project/aml/private/bank-import.json"""
import json, sys, urllib.request
ref, path = sys.argv[1], sys.argv[2]
payload = json.load(open(path))
TAG = "$aml_payload_7c1e$"

def run(obj):
    txt = json.dumps(obj, ensure_ascii=False)
    assert TAG not in txt
    body = json.dumps({"query": f"select aml._import({TAG}{txt}{TAG}::jsonb) as r"}).encode()
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/database/query", data=body, method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer proxy-injected"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())[0]["r"]

tot = {"questions_written": 0, "unchanged": 0, "validation_records": 0, "conflicts": []}
print("reference:", run({"topics": payload["topics"], "concepts": payload["concepts"]}))
qs = payload["questions"]
for i in range(0, len(qs), 100):
    r = run({"questions": qs[i:i + 100]})
    tot["questions_written"] += r["questions_written"]; tot["unchanged"] += r["unchanged"]; tot["conflicts"] += r["conflicts"]
recs = payload["validation_records"]
for i in range(0, len(recs), 300):
    tot["validation_records"] += run({"validation_records": recs[i:i + 300]})["validation_records"]
print(json.dumps(tot))
