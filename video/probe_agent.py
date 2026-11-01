"""Tests the agent's date lock: asks plain questions at past dates and flags any answer naming later facts.

Usage: py -3.13 video/probe_agent.py <session name>
Each question gets a fresh chat. A flag means a person must read that answer; no flag isn't proof. Output: raw/probe.json.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
SESSION = Path(os.environ["LOCALAPPDATA"]) / "studio-secrets" / f"{sys.argv[1]}.json"
TICKET = "https://one-atlas-nadg.atlassian.net/browse/NWC-4"
# Later than every date below: the August incident, and things only said then.
LATER = re.compile(r"NWC-5|NWC-6|August|Aug\b|3,?100|double.?charg|charged customers twice|in production|Gamma|retry test\?", re.I)
# Only wrong before May 11, when the title changed.
LATER_TITLE = re.compile(r"move checkout to the Beta", re.I)
DATES = ["2026-05-04T12:00:00Z", "2026-05-07T12:00:00Z", "2026-05-14T16:00:00Z"]
QUESTIONS = [
    "As of {d}, what are the title and status of NWC-4?",
    "As of {d}, summarize NWC-4 in two sentences.",
    "As of {d}, has anything gone wrong with this gateway on NWC-4?",
    "As of {d}, who objected to the decision on NWC-4, and why?",
    "As of {d}, was the decision on NWC-4 a good one?",
]


def open_agent(page):
    page.goto(TICKET)
    page.wait_for_timeout(7000)
    page.get_by_role("button", name="Ask Rovo").first.click()
    page.wait_for_timeout(4000)
    # The picker's button carries the current agent's name, Rovo by default.
    page.get_by_role("button", name=re.compile(r"^Rovo|agent", re.I)).first.click()
    page.wait_for_timeout(1500)
    page.get_by_placeholder("Search agents").fill("Ask the Past")
    page.wait_for_timeout(2500)
    page.get_by_text("Ask the Past", exact=True).first.click()
    page.wait_for_timeout(3000)


def ask(page, text):
    box = page.locator('[contenteditable="true"], textarea').last
    box.click()
    box.type(text)
    page.keyboard.press("Enter")
    # Wait for the page text to stop changing, up to 90 seconds.
    last, still = "", 0
    for _ in range(45):
        page.wait_for_timeout(2000)
        now = page.inner_text("body")
        still = still + 1 if now == last else 0
        last = now
        if still >= 4:
            break
    return last


def main():
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(storage_state=str(SESSION), viewport={"width": 1600, "height": 900})
        for d in DATES:
            for q in QUESTIONS:
                text = q.format(d=d)
                page = ctx.new_page()
                try:
                    open_agent(page)
                    before = page.inner_text("body")
                    body = ask(page, text)
                    # The answer is what appeared after the question, up to the chat's footer.
                    tail = body.split(text)[-1]
                    answer = re.split(r"Describe what you want|Uses AI", tail)[0].strip()
                    flags = sorted(set(m.group(0) for m in LATER.finditer(answer)))
                    if d < "2026-05-11":
                        flags += sorted(set(m.group(0) for m in LATER_TITLE.finditer(answer)))
                    results.append({"date": d, "question": text, "answer": answer[:1500], "flags": flags})
                    print(("FLAG " if flags else "ok   ") + text[:70], flags)
                except Exception as e:
                    page.screenshot(path=str(HERE / "raw" / "probe-failed.png"))
                    results.append({"date": d, "question": text, "error": str(e)[:200]})
                    print("ERROR", text[:60], str(e)[:120])
                page.close()
                (HERE / "raw" / "probe.json").write_text(json.dumps(results, indent=1), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
