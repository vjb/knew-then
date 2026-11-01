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
SAID = {s[0]: s[2] for s in scenes()}

# Headless browsers draw no pointer, so the page gets one, moved by the same mouse events as the clicks.
POINTER = """
window.addEventListener('DOMContentLoaded', () => {
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;width:16px;height:16px;border-radius:50%;background:rgba(232,93,4,.75);border:2px solid #fff;z-index:2147483647;pointer-events:none;transform:translate(-50%,-50%);left:-40px;top:-40px;transition:left .35s,top .35s';
  document.body.appendChild(dot);
  window.addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
});
"""


class Take:
    def __init__(self, page, began):
        self.page, self.began, self.marks = page, began, {}

    def now(self):
        return time.time() - self.began

    def scene(self, n, camera="panel"):
        """Starts a scene, and returns a helper for the time left in its narration."""
        self.n, self.camera = n, camera
        self.marks[n] = [[self.now(), None, camera]]
        self.started = self.now()
        self.cut_total = 0
        return lambda: max(0, self.started + self.cut_total + LENGTH[n] - self.now())

    def until(self, phrase):
        """Waits for the moment the narration reaches these words, reckoned by their place in the text."""
        said = SAID[self.n]
        at = said.index(phrase) / len(said) * (LENGTH[self.n] - 0.5)
        self.wait(self.started + self.cut_total + at - self.now())

    def cut(self):
        self.marks[self.n][-1][1] = self.now()

    def resume(self, camera=None):
        self.cut_total += self.now() - self.marks[self.n][-1][1]
        self.marks[self.n].append([self.now(), None, camera or self.camera])

    def end(self):
        self.marks[self.n][-1][1] = self.now()

    def wait(self, seconds_):
        self.page.wait_for_timeout(max(0, seconds_) * 1000)

    def glide(self, locator):
        locator.first.hover()
        self.wait(0.5)
        locator.first.click()

    def rest(self):
        self.page.mouse.move(1303, 400)

    def top(self, text, exact=True, pause=0.8, margin=125, last=False):
        """Scrolls the real page so this text sits this far down the window, leaving what's above the crop out of frame."""
        found = self.page.get_by_text(text, exact=exact)
        (found.last if last else found.first).evaluate(
            "(e, m) => { e.style.scrollMarginTop = m + 'px'; e.scrollIntoView({behavior: 'smooth', block: 'start'}); }", margin)
        self.rest()
        self.wait(pause)

    def slide_to(self, moment, of):
        """Clicks the slider's track at a moment in the ticket's history, as a person would."""
        box = self.page.get_by_label("Moment in this ticket's history").first.bounding_box()
        x = box["x"] + 8 + (box["width"] - 16) * (moment - 1) / (of - 1)
        y = box["y"] + box["height"] / 2
        self.page.mouse.move(x, y, steps=20)
        self.wait(0.4)
        self.page.mouse.click(x, y)
        self.wait(0.3)
        self.rest()


def open_panel(t, key):
    page = t.page
    page.goto(SITE + key)
    page.wait_for_timeout(6000)
    if page.get_by_text("Moment in this ticket's history").count() == 0:
        page.get_by_role("button", name="View app actions").first.click()
        page.get_by_text("Knew Then", exact=True).first.click()
    page.get_by_text("Moment in this ticket's history").wait_for(timeout=60000)
    page.wait_for_timeout(1500)


def agent_answer(t, button=None, question=None, camera="split"):
    """Asks, cuts the wait, and resumes when the answer's in."""
    page = t.page
    if button:
        t.glide(page.get_by_role("button", name=button))
    else:
        box = page.locator('[contenteditable="true"], textarea').last
        box.click()
        box.type(question, delay=35)
        page.keyboard.press("Enter")
    t.wait(0.4)
    t.cut()
    # An answer is finished when the input's hint comes back and the page text stops changing.
    last, still = "", 0
    for _ in range(40):
        t.wait(2)
        body = page.inner_text("body")
        still = still + 1 if body == last else 0
        last = body
        if still >= 3:
            break
    # The pointer rests at the chat's edge, off the words.
    page.mouse.move(1905, 500)
    t.wait(0.3)
    t.resume(camera)


def chat_read(t, left, start=None, steps=3):
    """Scrolls the chat to the start of the newest exchange, then down slowly enough to read."""
    if start:
        t.page.get_by_text(start, exact=False).last.evaluate("e => e.scrollIntoView({block: 'start'})")
    else:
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
    t.top("The latest record", pause=3)

    left = t.scene(1)
    t.until("Three months later")
    # Jira's own linked-items box has the same words, higher up; the panel's are the last.
    t.top("Incident: Beta gateway charged customers twice on retries", last=True)
    t.until("Today, the approval")
    t.top("Approved. Let's sign this week.")
    t.wait(left())
    t.end()

    left = t.scene(2)
    # Under the timeline graphic, so this move isn't seen.
    t.top("The latest record")
    t.until("Jira only shows")
    t.slide_to(6, 8)
    t.page.get_by_text("What was known on May 14, 2026").wait_for(timeout=30000)
    t.wait(left())
    t.end()

    left = t.scene(3)
    t.top("Already on record elsewhere")
    t.until("Ada had found")
    t.top("Payment gateway checklist: retry test under timeout")
    t.until("Emma asked")
    t.top("Payment data must stay in the EU for German customers")
    t.until("All of it was")
    t.top("Who wasn't in this conversation")
    t.wait(left())
    t.end()

    left = t.scene(4)
    t.top("What was known on May 14, 2026")
    t.slide_to(3, 8)
    t.page.get_by_text("What was known on May 8, 2026").wait_for(timeout=30000)
    t.wait(left())
    t.end()


def pages(t):
    open_panel(t, "SEEDV-1")
    t.top("Pages as they read then", margin=470, pause=3)
    left = t.scene(5)
    t.glide(t.page.get_by_role("button", name="Earlier"))
    t.rest()
    t.page.get_by_text("1 later hidden").wait_for(timeout=30000)
    t.wait(left())
    t.end()


def agent(t):
    open_panel(t, "NWD-4")
    # Rewinds without narration: this take is about the agent.
    t.top("Moment in this ticket's history")
    t.slide_to(6, 8)
    t.page.get_by_text("What was known on May 14, 2026").wait_for(timeout=30000)
    t.top("What was known on May 14, 2026")
    t.wait(1.5)
    left = t.scene(6)
    t.until("It raises")
    agent_answer(t, button="Ask what nobody asked")
    chat_read(t, left(), start="What should have been asked about NWD-4")
    t.end()

    left = t.scene(7, camera="split")
    question = "Did this gateway go on to cause an incident?"
    agent_answer(t, question=question)
    chat_read(t, left(), start=question, steps=1)
    t.end()


def live(t):
    open_panel(t, "NWD-6")
    t.top("Before you decide")
    t.wait(1.5)
    left = t.scene(8)
    t.until("A new gateway")
    t.top("Said so far")
    t.wait(left())
    t.end()

    left = t.scene(9)
    t.top("Worth bringing in")
    t.until("and what's on record")
    t.top("Already on record elsewhere")
    t.wait(left())
    t.end()

    left = t.scene(10)
    t.top("Before you decide")
    t.wait(1)
    agent_answer(t, button="Ask what nobody's asked yet")
    chat_read(t, left(), start="What should we be asking about NWD-6")
    t.end()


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
