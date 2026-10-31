"""Spike part 2: attach the validator to the Done transition by API, then try moving a ticket to Done."""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from validator_spike import api, ROOT

RULE = "ari:cloud:ecosystem::extension/e6031c15-e925-496d-857b-5ebd208b1c18/de11a978-4338-49d7-a65a-a21bbf361632/static/rr-gate"


def main():
    code, full = api("POST", "/rest/api/3/workflows", {"workflowNames": ["Software Simplified Workflow for Project RRS"]})
    w = full["workflows"][0]
    done = next(t for t in w["transitions"] if t["name"] == "Done")
    if not any("rr-gate" in json.dumps(v) for v in done["validators"]):
        done["validators"].append({"ruleKey": "forge:expression-validator", "parameters": {"key": RULE, "config": "{}"}})
        statuses = [{k: s[k] for k in ("statusReference", "name", "statusCategory", "description") if k in s} | {"id": s["id"]} for s in full["statuses"]]
        wf = {"id": w["id"], "version": w["version"], "description": w.get("description", ""), "statuses": w["statuses"],
              "transitions": w["transitions"], "startPointLayout": w.get("startPointLayout")}
        code, res = api("POST", "/rest/api/3/workflows/update", {"statuses": statuses, "workflows": [wf]})
        print("update", code, json.dumps(res)[:300] if code < 300 else "")
        if code >= 300:
            return
    code, issue = api("POST", "/rest/api/3/issue", {"fields": {"project": {"key": "RRS"}, "issuetype": {"name": "Task"}, "summary": "Go/no-go: advance compound"}})
    print("issue", code, issue.get("key") if code < 300 else "")
    if code >= 300:
        return
    code, res = api("POST", f"/rest/api/3/issue/{issue['key']}/transitions", {"transition": {"id": "41"}}, ok=True)
    print("move to Done:", code, str(res)[:300])
    print("BLOCKED" if code == 400 and "flagged result" in str(res) else "NOT BLOCKED")


if __name__ == "__main__":
    main()
