"""Records the live app for the video, one scene at a time, into raw/scene<N>.mp4.

Usage: py -3.13 video/record.py <session name> [scene numbers...]
Uses a saved session from studio-secrets. Agent answers are real; takes that go wrong get rerun, never edited.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
SITE = "https://one-atlas-nadg.atlassian.net/browse/"
SESSION = Path(os.environ["LOCALAPPDATA"]) / "studio-secrets" / f"{sys.argv[1]}.json"
LINKS = Path(os.environ["LOCALAPPDATA"]) / "Microsoft" / "WinGet" / "Packages"
FFMPEG = shutil.which("ffmpeg") or str(next(LINKS.rglob("ffmpeg.exe")))
SIZE = {"width": 1600, "height": 900}


def panel(page):
    """Opens the app's panel from the ticket's apps button, unless it's already open, and waits for it."""
    page.wait_for_timeout(6000)
    if page.get_by_text("Moment", exact=False).count() == 0:
        page.get_by_role("button", name="View app actions").first.click()
        page.get_by_role("menuitem", name="Knew Then").or_(page.get_by_text("Knew Then", exact=True)).first.click()
    page.get_by_text("Moment in this ticket's history").wait_for(timeout=60000)
    # The panel goes to the top: Jira's own linked-items box above it shows later facts, and must stay out of frame.
    page.get_by_text("Knew Then", exact=True).first.evaluate("e => e.scrollIntoView({block: 'start'})")
    page.mouse.wheel(0, -70)
    page.wait_for_timeout(1500)


def to_moment(page, label_part):
    """Steps back with the Earlier button until the moment line shows the wanted text."""
    for _ in range(12):
        if page.get_by_text(label_part, exact=False).count():
            return
        page.get_by_role("button", name="Earlier").click()
        page.wait_for_timeout(3500)
    raise SystemExit(f"never reached {label_part}")


def scene2(page):
    page.goto(SITE + "NWD-4")
    panel(page)
    page.wait_for_timeout(5000)


def scene3(page):
    page.goto(SITE + "NWD-4")
    panel(page)
    page.wait_for_timeout(1500)
    to_moment(page, "What was known on May 14, 2026")
    page.wait_for_timeout(4000)


def scene4(page):
    page.goto(SITE + "NWD-4")
    panel(page)
    to_moment(page, "What was known on May 14, 2026")
    page.get_by_text("Who wasn't in this conversation").scroll_into_view_if_needed()
    page.wait_for_timeout(5000)
    page.get_by_text("Already on record elsewhere").scroll_into_view_if_needed()
    page.wait_for_timeout(5000)


def ask(page, button):
    page.get_by_role("button", name=button).scroll_into_view_if_needed()
    page.wait_for_timeout(1000)
    page.get_by_role("button", name=button).click()
    # Real answers take a while; the build trims the wait and marks it.
    page.wait_for_timeout(30000)


def scene5(page):
    page.goto(SITE + "NWD-4")
    panel(page)
    to_moment(page, "What was known on May 14, 2026")
    ask(page, "Ask what nobody asked")


def scene7(page):
    page.goto(SITE + "NWD-6")
    panel(page)
    page.wait_for_timeout(3000)
    ask(page, "Ask what nobody's asked yet")


def scene6(page):
    """Asks the agent directly, in its own chat, with the rewound panel beside it. The picker is clicked by position."""
    page.goto(SITE + "NWD-4")
    panel(page)
    to_moment(page, "What was known on May 14, 2026")
    page.get_by_role("button", name="Ask Rovo").first.click()
    page.wait_for_timeout(4000)
    page.mouse.click(1270, 79)
    page.wait_for_timeout(1500)
    page.get_by_placeholder("Search agents").fill("Ask the Past")
    page.wait_for_timeout(2500)
    options = page.get_by_text("Ask the Past", exact=True)
    next(options.nth(i) for i in range(options.count()) if (options.nth(i).bounding_box() or {"x": 0})["x"] > 1100).click()
    page.wait_for_timeout(3000)
    box = page.locator('[contenteditable="true"], textarea').last
    box.click()
    box.type("As of 2026-05-14T16:00:00Z, did this gateway go on to cause an incident on NWD-4?", delay=25)
    page.keyboard.press("Enter")
    page.wait_for_timeout(30000)


SCENES = {2: scene2, 3: scene3, 4: scene4, 5: scene5, 6: scene6, 7: scene7}


def main():
    wanted = [int(a) for a in sys.argv[2:]] or list(SCENES)
    RAW.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for n in wanted:
            tmp = RAW / f"tmp{n}"
            shutil.rmtree(tmp, ignore_errors=True)
            ctx = browser.new_context(storage_state=str(SESSION), viewport=SIZE, record_video_dir=str(tmp), record_video_size=SIZE)
            page = ctx.new_page()
            try:
                SCENES[n](page)
                page.screenshot(path=str(RAW / f"scene{n}-end.png"))
            except Exception as e:
                page.screenshot(path=str(RAW / f"scene{n}-failed.png"))
                print(f"scene {n} failed: {str(e)[:200]}")
            ctx.close()
            webm = next(tmp.glob("*.webm"))
            subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(webm), "-c:v", "libx264", "-pix_fmt", "yuv420p", str(RAW / f"scene{n}.mp4")], check=True)
            shutil.rmtree(tmp, ignore_errors=True)
            print(f"scene {n} recorded")
        browser.close()


if __name__ == "__main__":
    main()
