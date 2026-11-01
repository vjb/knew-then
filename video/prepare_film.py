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
# Where the camera moves to in each scene, as x, y and zoom. The panel's on the left of the frame, the chat on the right.
ZOOM = {1: (0.35, 0.22, 1.4), 2: (0.35, 0.18, 1.4), 3: (0.35, 0.25, 1.4), 4: (0.35, 0.25, 1.35), 5: (0.98, 0.30, 1.32),
        6: (0.98, 0.25, 1.32), 7: (0.35, 0.18, 1.35), 8: (0.35, 0.25, 1.4), 9: (0.98, 0.30, 1.32)}
KICKER = {1: "TODAY", 2: "REWIND", 3: "ON RECORD", 4: "PAGES TOO", 5: "THE AGENT", 6: "THE AGENT", 7: "STILL OPEN", 8: "STILL OPEN", 9: "BEFORE YOU DECIDE"}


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
        parts = [{"start": round(a * FPS), "frames": round((b - a) * FPS)} for a, b in mark["parts"]] if mark else []
        out.append({"n": n, "from": at, "frames": frames, "audio": f"voice{n}.mp3", "take": mark["take"] if mark else None, "parts": parts,
                    "shortened": bool(mark and len(mark["parts"]) > 1), "zoom": ZOOM.get(n, (0.5, 0.5, 1)), "kicker": KICKER.get(n, "")})
        at += frames
    total = at + 2 * FPS
    (PUB / "plan.json").write_text(json.dumps({"fps": FPS, "openFrames": OPEN_SECONDS * FPS, "totalFrames": total, "scenes": out}, indent=1), encoding="utf-8")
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
