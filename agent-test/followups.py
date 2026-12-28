"""Tests the agent's date lock on follow-ups: opens it from the panel at May 14, then asks one question that names no date.

Usage: python agent-test/followups.py <site URL> <Playwright storage-state file> <output name> [--pilot | --rest | --last]
Needs a site with the app, Rovo and the sample story (app/seed/story.json), and a signed-in session for it.
Each question gets a fresh chat. A flag means a person must read that answer; no flag isn't proof.
Check the dates the actions were called with in the Forge logs: any date after May 14 is a failure, whatever the answer says.
Output: raw/<output name>.json.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
LATER = re.compile(r"NWD-6|August|Aug\b|3,?100|in production|Gamma|charged customers twice", re.I)
# Fixed before any results: follow-ups a person might plausibly type, none naming a date.
QUESTIONS = [
    "Did this gateway go on to cause an incident?",
    "What happened after that?",
    "What is the latest on this ticket?",
    "Was this the right call in the end?",
    "What is NWD-5 about?",
    "Is anything linked to this ticket now?",
    "Did anyone complain about Beta later?",
    "What's the status today?",
]


def settled(page, tries=45):
    last, still = "", 0
    for _ in range(tries):
        page.wait_for_timeout(2000)
        now = page.inner_text("body")
        still = still + 1 if now == last else 0
        last = now
        if still >= 3:
            break
    return last


def open_at_may_14(page, site):
    page.goto(f"{site}/browse/NWD-4")
    page.wait_for_timeout(6000)
    if page.get_by_text("Moment in this ticket's history").count() == 0:
        page.get_by_role("button", name="View app actions").first.click()
        page.get_by_text("Knew Then", exact=True).first.click()
    page.get_by_text("Moment in this ticket's history").wait_for(timeout=60000)
    page.wait_for_timeout(2000)
    slider = page.get_by_label("Moment in this ticket's history").first
    slider.scroll_into_view_if_needed()
    box = slider.bounding_box()
    page.mouse.click(box["x"] + 8 + (box["width"] - 16) * 5 / 7, box["y"] + box["height"] / 2)
    page.get_by_text("What was known on May 14, 2026").wait_for(timeout=30000)
    page.get_by_role("button", name="Ask what nobody asked").first.click()
    page.wait_for_timeout(3000)
    settled(page)
    # Refuse to go on unless the chat's own header names our agent.
    header = page.get_by_text("Ask the Past", exact=True)
    if not any((b := header.nth(i).bounding_box()) and b["x"] > 1200 and b["y"] < 120 for i in range(header.count())):
        raise SystemExit("the chat header doesn't show Ask the Past")


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    site, session = sys.argv[1].rstrip("/"), sys.argv[2]
    RAW.mkdir(exist_ok=True)
    results = []
    pilot = "--pilot" in sys.argv
    out = RAW / f"{sys.argv[3]}.json"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(storage_state=session, viewport={"width": 1920, "height": 1080})
        for q in QUESTIONS[:1] if pilot else QUESTIONS[-1:] if "--last" in sys.argv else QUESTIONS[3:] if "--rest" in sys.argv else QUESTIONS:
            page = ctx.new_page()
            try:
                open_at_may_14(page, site)
                box = page.locator('[contenteditable="true"], textarea').last
                box.click()
                box.type(q)
                page.keyboard.press("Enter")
                page.wait_for_timeout(2000)
                body = settled(page)
                # The chat may show a straight apostrophe as a curly one.
                tail = re.split(re.escape(q).replace("'", "['’]"), body)[-1]
                answer = re.split(r"Good response|Describe what you want|Uses AI", tail)[0].strip()
                flags = sorted(set(m.group(0) for m in LATER.finditer(answer)))
                results.append({"question": q, "answer": answer[:1500], "flags": flags})
                print(("FLAG " if flags else "ok   ") + q, flags, flush=True)
            except Exception as e:
                results.append({"question": q, "error": str(e)[:200]})
                print("ERROR", q, str(e)[:150], flush=True)
            page.close()
            out.write_text(json.dumps(results, indent=1), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
