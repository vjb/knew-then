"""Spike: can a script attach the Forge validator to a workflow, so a judge configures nothing?

Usage: py -3.13 spike/validator_spike.py
Reads FORGE_EMAIL and FORGE_API_TOKEN from .env; never prints them. Creates project RRS on the site.
"""
import base64
import json
import pathlib
import sys
import urllib.error
import urllib.request
import uuid

SITE = "https://vjbdev.atlassian.net"
ROOT = pathlib.Path(__file__).resolve().parent.parent
env = dict(l.strip().split("=", 1) for l in open(ROOT / ".env", encoding="utf-8-sig") if "=" in l)
AUTH = base64.b64encode(f"{env['FORGE_EMAIL']}:{env['FORGE_API_TOKEN']}".encode()).decode()


def api(method, path, body=None, ok=False):
    req = urllib.request.Request(SITE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Basic " + AUTH, "Content-Type": "application/json", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return r.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        if not ok:
            print("HTTP", e.code, method, path, raw[:900])
        return e.code, raw


def main():
    code, me = api("GET", "/rest/api/3/myself")
    print("myself", code)
    code, proj = api("GET", "/rest/api/3/project/RRS", ok=True)
    if code != 200:
        code, proj = api("POST", "/rest/api/3/project", {
            "key": "RRS", "name": "Result Radius Spike", "leadAccountId": me["accountId"], "projectTypeKey": "software",
            "projectTemplateKey": "com.pyxis.greenhopper.jira:gh-simplified-kanban-classic"})
        print("create project", code)
        if code >= 300:
            return
    code, wf = api("GET", "/rest/api/3/workflow/search?queryString=RRS&expand=transitions.rules,statuses&maxResults=5")
    print("workflow search", code, [v["id"]["name"] for v in wf.get("values", [])])
    if not wf.get("values"):
        return
    name = wf["values"][0]["id"]["name"]
    entity = wf["values"][0]["id"].get("entityId")
    code, cap = api("GET", f"/rest/api/3/workflows/capabilities?workflowId={entity}")
    if code != 200:
        return
    print("capability keys", list(cap))
    forge = [r for r in cap.get("connectRules", []) + cap.get("forgeRules", []) + cap.get("systemRules", []) if "forge" in json.dumps(r).lower() or "result" in json.dumps(r).lower()]
    print("forge-like rules", json.dumps(forge)[:900])
    code, full = api("POST", "/rest/api/3/workflows", {"workflowNames": [name]})
    print("read workflow", code)
    if code != 200:
        return
    w = full["workflows"][0]
    print("transitions", [(t.get("id"), t.get("name"), t.get("type")) for t in w["transitions"]])
    (ROOT / "spike/workflow.json").write_text(json.dumps(full, indent=1), encoding="utf-8")
    print("saved", uuid.uuid4().hex[:4])


if __name__ == "__main__":
    sys.exit(main())
