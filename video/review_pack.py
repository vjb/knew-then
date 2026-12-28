"""Builds what the blind reviewers get from the finished film: only what a viewer could see and hear.

Usage: py -3.13 video/review_pack.py <folder>
Writes frame-MMmSSs.jpg every 3 seconds, captions.srt timed to the film, soundtrack.mp3 (the final mix only) and audio-measurements.txt.
"""
import re
import subprocess
import sys
from pathlib import Path

from build import FFMPEG, seconds

HERE = Path(__file__).resolve().parent
FILM = HERE / "out" / "film-final.mp4"
OPEN_SECONDS = 6
EVERY = 3


def stamp(ms):
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def shifted_captions():
    """The captions are timed from the first narration, so they move by the length of the cold open."""
    text = (HERE / "out" / "film-no-open-offset.srt").read_text(encoding="utf-8")

    def move(m):
        h, mi, s, ms = (int(x) for x in m.groups())
        return stamp((h * 3600 + mi * 60 + s) * 1000 + ms + OPEN_SECONDS * 1000)
    return re.sub(r"(\d\d):(\d\d):(\d\d),(\d\d\d)", move, text)


def measure(film):
    """Loudness, peaks and silences of the final mix, from plain ffmpeg filters."""
    run = lambda f: subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-v", "verbose", "-i", str(film), "-af", f, "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    loud = run("ebur128=peak=true")
    summary = re.split(r"\n\[|\nframe=", loud[loud.rfind("Summary:"):])[0].strip()
    moments = re.findall(r"\bt:\s*([\d.]+).*?\bS:\s*(-?[\d.]+)", loud)
    # Short-term loudness once a second is enough to see swings.
    seen, rows = set(), []
    for t, s in moments:
        sec = int(float(t))
        if sec not in seen:
            seen.add(sec)
            rows.append(f"{sec:>4}s  {s} LUFS")
    silence = "\n".join(re.findall(r"silence_(?:start|end).*", run("silencedetect=noise=-40dB:d=0.7")))
    return f"Final mix only.\n\n# Overall (ebur128)\n{summary}\n\n# Short-term loudness, once a second\n" + "\n".join(rows) + f"\n\n# Silences below -40 dB, at least 0.7 s\n{silence or 'none'}\n"


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    length = seconds(FILM)
    names = []
    for at in range(0, int(length), EVERY):
        name = f"frame-{at // 60:02}m{at % 60:02}s.jpg"
        subprocess.run([FFMPEG, "-y", "-v", "error", "-ss", str(at + 0.5), "-i", str(FILM), "-frames:v", "1", "-q:v", "3", str(out / name)], check=True)
        names.append(name)
    (out / "captions.srt").write_text(shifted_captions(), encoding="utf-8")
    subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(FILM), "-vn", "-c:a", "libmp3lame", "-b:a", "128k", str(out / "soundtrack.mp3")], check=True)
    (out / "audio-measurements.txt").write_text(measure(FILM), encoding="utf-8")
    print(f"{len(names)} frames, {length:.0f} seconds")


if __name__ == "__main__":
    main()
