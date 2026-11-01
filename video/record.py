"""Records the live app for the video in continuous takes, paced by the narration, and notes which parts to keep.

Usage: py -3.13 video/record.py [take names: rewind pages agent live]
Sessions come from studio-secrets. Everything on screen is the real app; agent answers are real, and a bad take is rerun, never edited.
Writes raw/<take>.mp4 and raw/marks.json: for each scene, the take and the stretches of it to keep.
Long waits for the agent are cut, and the film labels those scenes.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

from build import narrate, scenes, seconds

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
SITE = "https://one-atlas-nadg.atlassian.net/browse/"
SECRETS = Path(os.environ["LOCALAPPDATA"]) / "studio-secrets"
LINKS = Path(os.environ["LOCALAPPDATA"]) / "Microsoft" / "WinGet" / "Packages"
FFMPEG = shutil.which("ffmpeg") or str(next(LINKS.rglob("ffmpeg.exe")))
SIZE = {"width": 1920, "height": 1080}
VIDEO = {"width": 1920, "height": 1080}
LENGTH = {s[0]: seconds(narrate(s[2])) + 0.5 for s in scenes()}

# Headless browsers draw no pointer, so the page gets one, moved by the same mouse events as the clicks.
POINTER = """
window.addEventListener('DOMContentLoaded', () => {
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;width:22px;height:22px;border-radius:50%;background:rgba(232,93,4,.75);border:2px solid #fff;z-index:2147483647;pointer-events:none;transform:translate(-50%,-50%);left:-40px;top:-40px;transition:left .35s,top .35s';
  document.body.appendChild(dot);
  window.addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
});
"""


class Take:
    def __init__(self, page, began):
        self.page, self.began, self.marks = page, began, {}

    def now(self):
        return time.time() - self.began

    def scene(self, n):
        """Starts a scene, and returns a helper for the time left in its narration."""
        self.marks[n] = [[self.now(), None]]
        self.finish = self.now() + LENGTH[n]
        self.cut_total = 0
        return lambda: max(0, self.finish + self.cut_total - self.now())

    def cut(self, n):
        self.marks[n][-1][1] = self.now()

    def resume(self, n):
        self.cut_total += self.now() - self.marks[n][-1][1]
        self.marks[n].append([self.now(), None])

    def end(self, n):
        self.marks[n][-1][1] = self.now()

    def wait(self, seconds_):
        self.page.wait_for_timeout(max(0, seconds_) * 1000)

    def glide(self, locator):
        locator.first.hover()
        self.wait(0.5)
        locator.first.click()

    def scroll_to(self, text, pause=0.8):
        self.page.get_by_text(text, exact=True).first.evaluate("e => e.scrollIntoView({behavior: 'smooth', block: 'start'})")
        self.wait(pause)
        self.page.mouse.wheel(0, -70)
        self.wait(pause)


def open_panel(t, key):
    page = t.page
    page.goto(SITE + key)
    page.wait_for_timeout(6000)
    if page.get_by_text("Moment in this ticket's history").count() == 0:
        page.get_by_role("button", name="View app actions").first.click()
        page.get_by_text("Knew Then", exact=True).first.click()
    page.get_by_text("Moment in this ticket's history").wait_for(timeout=60000)
    page.wait_for_timeout(1500)


def agent_answer(t, n, button=None, question=None):
    """Asks, cuts the wait, and resumes when the answer's in."""
    page = t.page
    if button:
        t.glide(page.get_by_role("button", name=button))
    else:
        box = page.locator('[contenteditable="true"], textarea').last
        box.click()
        box.type(question, delay=35)
        page.keyboard.press("Enter")
    t.wait(1.5)
    t.cut(n)
    # An answer is finished when the input's hint comes back and the page text stops changing.
    last, still = "", 0
    for _ in range(40):
        t.wait(2)
        body = page.inner_text("body")
        still = still + 1 if body == last else 0
        last = body
        if still >= 3:
            break
    t.resume(n)


def chat_read(t, left, steps=3):
    """Scrolls the chat up to the newest answer's start, then down slowly enough to read."""
    t.page.mouse.move(1650, 500)
    t.page.mouse.wheel(0, -1500)
    each = max(1.0, left / (steps + 1))
    t.wait(each)
    for _ in range(steps):
        t.page.mouse.wheel(0, 170)
        t.wait(each)


def rewind(t):
    open_panel(t, "NWD-4")
    # Start at the latest moment, whatever an earlier run left behind.
    later = t.page.get_by_role("button", name="Later")
    while later.is_enabled():
        later.click()
        t.wait(3.5)
    t.scroll_to("Knew Then")
    t.wait(1.5)

    left = t.scene(1)
    t.wait(left())
    t.end(1)

    left = t.scene(2)
    t.wait(left() - 11)
    t.glide(t.page.get_by_role("button", name="Earlier"))
    t.page.get_by_text("Moment 7 of 8", exact=False).wait_for(timeout=30000)
    t.wait(1.5)
    t.glide(t.page.get_by_role("button", name="Earlier"))
    t.page.get_by_text("What was known on May 14, 2026").wait_for(timeout=30000)
    t.wait(left())
    t.end(2)

    left = t.scene(3)
    t.scroll_to("Who wasn't in this conversation")
    t.wait(left() * 0.35)
    t.scroll_to("Already on record elsewhere")
    t.wait(left())
    t.end(3)


def pages(t):
    open_panel(t, "SEEDV-1")
    t.page.get_by_text("Knew Then", exact=True).first.evaluate("e => e.scrollIntoView({block: 'start'})")
    t.page.mouse.wheel(0, 200)
    t.wait(1)
    left = t.scene(4)
    t.glide(t.page.get_by_role("button", name="Earlier"))
    t.wait(left())
    t.end(4)


def agent(t):
    open_panel(t, "NWD-4")
    # Rewinds without narration: this take is about the agent.
    for _ in range(8):
        if t.page.get_by_text("What was known on May 14, 2026").count():
            break
        t.page.get_by_role("button", name="Earlier").click()
        t.wait(3.5)
    t.page.get_by_role("button", name="Ask what nobody asked").scroll_into_view_if_needed()
    t.wait(1.5)
    left = t.scene(5)
    agent_answer(t, 5, button="Ask what nobody asked")
    chat_read(t, left())
    t.end(5)

    left = t.scene(6)
    agent_answer(t, 6, question="Did this gateway go on to cause an incident?")
    t.wait(left())
    t.end(6)


def live(t):
    open_panel(t, "NWD-6")
    t.page.mouse.move(600, 300)
    t.page.get_by_text("Decision: which payment gateway for the EU launch?").first.evaluate("e => e.scrollIntoView({block: 'center'})")
    t.wait(1.5)
    left = t.scene(7)
    t.wait(left() * 0.45)
    t.scroll_to("Knew Then")
    t.wait(left())
    t.end(7)

    left = t.scene(8)
    t.scroll_to("Worth bringing in")
    t.wait(left() * 0.5)
    t.scroll_to("Already on record elsewhere")
    t.wait(left())
    t.end(8)

    left = t.scene(9)
    agent_answer(t, 9, button="Ask what nobody's asked yet")
    chat_read(t, left())
    t.end(9)


TAKES = {"rewind": (rewind, "alias1"), "pages": (pages, "alias2"), "agent": (agent, "alias1"), "live": (live, "alias1")}


def main():
    wanted = sys.argv[1:] or list(TAKES)
    RAW.mkdir(exist_ok=True)
    marks_file = RAW / "marks.json"
    marks = json.loads(marks_file.read_text(encoding="utf-8")) if marks_file.exists() else {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name in wanted:
            work, session = TAKES[name]
            tmp = RAW / f"tmp-{name}"
            shutil.rmtree(tmp, ignore_errors=True)
            ctx = browser.new_context(storage_state=str(SECRETS / f"{session}.json"), viewport=SIZE, record_video_dir=str(tmp), record_video_size=VIDEO)
            ctx.add_init_script(POINTER)
            page = ctx.new_page()
            take = Take(page, time.time())
            try:
                work(take)
                for n, parts in take.marks.items():
                    marks[str(n)] = {"take": name, "parts": parts}
                print(f"{name} recorded")
            except Exception as e:
                print(f"{name} FAILED: {str(e)[:300]}")
            # A picture for checking only: losing it must not lose the take.
            try:
                page.screenshot(path=str(RAW / f"{name}-end.png"), timeout=8000)
            except Exception:
                print(f"{name}: no end picture")
            ctx.close()
            webm = next(tmp.glob("*.webm"))
            subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(webm), "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", str(RAW / f"{name}.mp4")], check=True)
            shutil.rmtree(tmp, ignore_errors=True)
            marks_file.write_text(json.dumps(marks, indent=1), encoding="utf-8")
        browser.close()
    marks_file.write_text(json.dumps(marks, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
