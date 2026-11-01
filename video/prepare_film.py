"""Works out the film's timing from the script's narration and the recording's marks, and copies media for Remotion.

Usage: py -3.13 video/prepare_film.py     Output: film/public/, and out/film.srt for captions.
"""
import json
import shutil
from pathlib import Path

from build import captions, narrate, scenes, seconds

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
PUB = HERE / "film" / "public"
FPS = 30
OPEN_SECONDS = 6
# What each camera shows, in pixels of the take, and where on the 1920x1080 film.
# "panel" is only the panel column, so nothing of Jira's later facts is in frame. "split" sets the panel's date beside the chat.
CAMERAS = {
    "panel": [{"x": 300, "y": 100, "w": 1010, "h": 568, "dx": 110, "dy": 40, "dw": 1700, "dh": 956}],
    # Only the panel's page section, which sits low in the window, with the version beside the page's title.
    "pages": [{"x": 340, "y": 450, "w": 1010, "h": 290, "dx": 110, "dy": 270, "dw": 1700, "dh": 488}],
    "split": [{"x": 300, "y": 100, "w": 730, "h": 675, "dx": 60, "dy": 40, "dw": 1035, "dh": 956},
              {"x": 1482, "y": 60, "w": 438, "h": 563, "dx": 1115, "dy": 40, "dw": 745, "dh": 956}],
}
# What the crop leaves out, said on screen.
NOTE = {5: "Rewound to February 10, 2026  ·  a real page on the demo site"}
KICKER = {1: "TODAY", 2: "REWIND", 3: "ON RECORD", 4: "EVERY FIELD", 5: "PAGES TOO", 6: "THE AGENT", 7: "THE AGENT", 8: "STILL OPEN", 9: "STILL OPEN", 10: "BEFORE YOU DECIDE"}


def main():
    PUB.mkdir(parents=True, exist_ok=True)
    marks = json.loads((RAW / "marks.json").read_text(encoding="utf-8"))
    out, at = [], OPEN_SECONDS * FPS
    all_scenes = scenes()
    durations = []
    for n, title, said in all_scenes:
        audio = narrate(said)
        shutil.copy(audio, PUB / f"voice{n}.mp3")
        dur = seconds(audio) + 0.5
        durations.append(dur)
        frames = round(dur * FPS)
        mark = marks.get(str(n))
        parts = [{"start": round(a * FPS), "frames": round((b - a) * FPS), "panes": CAMERAS["pages" if mark["take"] == "pages" else cam]}
                 for a, b, cam in mark["parts"]] if mark else []
        out.append({"n": n, "from": at, "frames": frames, "audio": f"voice{n}.mp3", "take": mark["take"] if mark else None, "parts": parts,
                    "shortened": bool(mark and len(mark["parts"]) > 1), "kicker": KICKER.get(n, ""), "note": NOTE.get(n, "")})
        at += frames
    total = at + 2 * FPS
    # The timeline graphic ends as the narration reaches the real app.
    said = next(x[2] for x in all_scenes if x[0] == 2)
    timeline = round(said.index("Jira only shows") / len(said) * (durations[1] - 0.5) * FPS)
    (PUB / "plan.json").write_text(json.dumps({"fps": FPS, "openFrames": OPEN_SECONDS * FPS, "totalFrames": total, "timelineFrames": timeline, "scenes": out}, indent=1), encoding="utf-8")
    for take in {m["take"] for m in marks.values()}:
        shutil.copy(RAW / f"{take}.mp4", PUB / f"{take}.mp4")
    shutil.copy(HERE / "audio" / "music.mp3", PUB / "music.mp3")
    # Captions shift by the cold open.
    srt = captions(all_scenes, durations)
    (HERE / "out").mkdir(exist_ok=True)
    (HERE / "out" / "film-no-open-offset.srt").write_text(srt, encoding="utf-8")
    print(f"{total / FPS:.0f} seconds, {len(out)} scenes")
    for s in out:
        used = sum(p["frames"] for p in s["parts"])
        print(s["n"], s["take"], f"{s['frames'] / FPS:.1f}s", f"footage {used / FPS:.1f}s", "cut" if s["shortened"] else "")


if __name__ == "__main__":
    main()
