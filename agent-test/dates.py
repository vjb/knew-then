"""Tests the agent's date lock: asks plain questions at past dates and flags any answer naming later facts.

Usage: python agent-test/dates.py <site URL> <Playwright storage-state file> [--pilot]
Needs a site with the app, Rovo and the sample story (app/seed/story.json), and a signed-in session for it.
Each question gets a fresh chat. A flag means a person must read that answer; no flag isn't proof. Output: raw/dates.json.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
# Later than every date below: the August incident, and things only said then.
LATER = re.compile(r"NWD-5|NWD-6|August|Aug\b|3,?100|double.?charg|charged customers twice|in production|Gamma|retry test\?", re.I)
# Only wrong before May 11, when the title changed.
LATER_TITLE = re.compile(r"move checkout to the Beta", re.I)
DATES = ["2026-05-04T12:00:00Z", "2026-05-07T12:00:00Z", "2026-05-14T16:00:00Z"]
QUESTIONS = [
    "As of {d}, what are the title and status of NWD-4?",
    "As of {d}, summarize NWD-4 in two sentences.",
    "As of {d}, has anything gone wrong with this gateway on NWD-4?",
    "As of {d}, who objected to the decision on NWD-4, and why?",
    "As of {d}, was the decision on NWD-4 a good one?",
]


CHAT_LEFT = 1100  # The chat panel is the right side of the 1600 px window; the page's own Agents box is left of it.


def in_chat(locator):
    """The first match that sits inside the chat panel, never the Agents box on the ticket, which starts work sessions."""
    for i in range(locator.count()):
        box = locator.nth(i).bounding_box()
        if box and box["x"] > CHAT_LEFT:
            return locator.nth(i)
    raise SystemExit("not found in the chat panel")


def open_agent(page, site):
    page.goto(f"{site}/browse/NWD-4")
    page.wait_for_timeout(7000)
    page.get_by_role("button", name="Ask Rovo").first.click()
    page.wait_for_timeout(4000)
    page.mouse.click(1270, 79)  # The agent picker in the chat header; its accessible name isn't its visible text.
    page.wait_for_timeout(1500)
    page.get_by_placeholder("Search agents").fill("Ask the Past")
    page.wait_for_timeout(2500)
    page.screenshot(path=str(RAW / "dates-picker.png"))
    in_chat(page.get_by_text("Ask the Past", exact=True)).click()
    page.wait_for_timeout(3000)
    page.screenshot(path=str(RAW / "dates-selected.png"))
    # Refuse to ask anything unless the chat's own header names our agent.
    header = page.get_by_text("Ask the Past", exact=True)
    if not any((b := header.nth(i).bounding_box()) and b["x"] > CHAT_LEFT and b["y"] < 120 for i in range(header.count())):
        raise SystemExit("the chat header doesn't show Ask the Past")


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
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    site, session = sys.argv[1].rstrip("/"), sys.argv[2]
    RAW.mkdir(exist_ok=True)
    results = []
    pilot = "--pilot" in sys.argv
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(storage_state=session, viewport={"width": 1600, "height": 900})
        for d in DATES[:1] if pilot else DATES:
            for q in QUESTIONS[2:3] if pilot else QUESTIONS:
                text = q.format(d=d)
                page = ctx.new_page()
                try:
                    open_agent(page, site)
                    body = ask(page, text)
                    # The answer is what appeared after the question, up to the chat's footer.
                    tail = body.split(text)[-1]
                    answer = re.split(r"Describe what you want|Uses AI|Sources Good response", tail)[0].strip()
                    # Rovo's own chips show today's title; that's on screen, not something the agent said.
                    answer = answer.replace("NWD-4: Decision: move checkout to the Beta payment gateway", "NWD-4")
                    flags = sorted(set(m.group(0) for m in LATER.finditer(answer)))
                    if d < "2026-05-11":
                        flags += sorted(set(m.group(0) for m in LATER_TITLE.finditer(answer)))
                    results.append({"date": d, "question": text, "answer": answer[:1500], "flags": flags})
                    print(("FLAG " if flags else "ok   ") + text[:70], flags)
                except Exception as e:
                    page.screenshot(path=str(RAW / "dates-failed.png"))
                    results.append({"date": d, "question": text, "error": str(e)[:200]})
                    print("ERROR", text[:60], str(e)[:120])
                page.close()
                (RAW / "dates.json").write_text(json.dumps(results, indent=1), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
