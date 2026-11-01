"""Builds the video from SCRIPT.md: narration for each scene, a picture for each scene, one cut with captions.

Usage: py -3.13 video/build.py
For each scene, it uses raw/scene<N>.mp4 if there's a recording, then raw/scene<N>.png, then a plain title card.
Narration is cached by its text, so only changed lines spend ElevenLabs credits. The key is never printed.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import textwrap
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ENV = HERE.parent.parent / "studio" / ".env"
AUDIO, RAW, OUT = HERE / "audio", HERE / "raw", HERE / "out"
VOICE = "JBFqnCBsd6RMkjVDRZzb"  # George: warm storyteller, chosen by vjb
W, H = 1920, 1080
FONT = "C:/Windows/Fonts/segoeui.ttf"
FONT_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
LINKS = Path(os.environ["LOCALAPPDATA"]) / "Microsoft" / "WinGet" / "Packages"


def tool(name):
    found = shutil.which(name)
    return found or str(next(LINKS.rglob(f"{name}.exe")))


FFMPEG, FFPROBE = tool("ffmpeg"), tool("ffprobe")


def key():
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("ELEVEN_LABS_API_KEY="):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise SystemExit("ELEVEN_LABS_API_KEY not found")


def scenes():
    """(number, title, narration) from the script's headings and quoted lines."""
    text = (HERE / "SCRIPT.md").read_text(encoding="utf-8")
    out = []
    for m in re.finditer(r"^## (\d+)\. ([^(\n]+?) \(.*?\n(.*?)(?=^## |\Z)", text, re.M | re.S):
        said = " ".join(l[2:].strip() for l in m.group(3).splitlines() if l.startswith("> "))
        if said:
            out.append((int(m.group(1)), m.group(2).strip(), said))
    return out


def narrate(said):
    AUDIO.mkdir(exist_ok=True)
    f = AUDIO / f"{hashlib.sha256((VOICE + said).encode()).hexdigest()[:16]}.mp3"
    if f.exists():
        return f
    body = json.dumps({"text": said, "model_id": "eleven_multilingual_v2"}).encode()
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}?output_format=mp3_44100_128", data=body,
                                 headers={"xi-api-key": key(), "Content-Type": "application/json", "User-Agent": "curl/8"})
    with urllib.request.urlopen(req, timeout=120) as r:
        f.write_bytes(r.read())
    return f


def seconds(f):
    return float(subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                                capture_output=True, text=True, check=True).stdout)


def card(title, note=""):
    img = Image.new("RGB", (W, H), "#0C2340")
    d = ImageDraw.Draw(img)
    d.text((W / 2, H / 2 - 30), title, font=ImageFont.truetype(FONT_BOLD, 76), fill="white", anchor="mm")
    if note:
        d.text((W / 2, H / 2 + 60), note, font=ImageFont.truetype(FONT, 36), fill="#B3C5DC", anchor="mm")
    return img


def caption_layer(img, said, sample):
    """A bottom caption and the sample-data label, drawn onto a still."""
    img = img.convert("RGB")
    img.thumbnail((W, H))
    frame = Image.new("RGB", (W, H), "#FFFFFF")
    frame.paste(img, ((W - img.width) // 2, (H - img.height) // 2))
    d = ImageDraw.Draw(frame, "RGBA")
    if sample:
        d.rounded_rectangle((W - 320, 24, W - 24, 76), 10, fill=(12, 35, 64, 230))
        d.text((W - 172, 50), "Sample data", font=ImageFont.truetype(FONT_BOLD, 28), fill="white", anchor="mm")
    return frame


def srt_time(t):
    ms = int(t * 1000)
    return f"{ms // 3600000:02}:{ms % 3600000 // 60000:02}:{ms % 60000 // 1000:02},{ms % 1000:03}"


def captions(all_scenes, durations):
    """Captions split into short lines, timed by each line's share of the scene's words."""
    rows, start = [], 0.0
    for (_, _, said), dur in zip(all_scenes, durations):
        lines = textwrap.wrap(said, 70)
        words = sum(len(l.split()) for l in lines)
        t = start
        for l in lines:
            step = dur * len(l.split()) / words
            rows.append((t, t + step, l))
            t += step
        start += dur
    return "\n".join(f"{i}\n{srt_time(a)} --> {srt_time(b)}\n{l}\n" for i, (a, b, l) in enumerate(rows, 1))


def clip(n, title, said, audio, dur):
    out = OUT / f"scene{n}.mp4"
    still = RAW / f"scene{n}.png"
    common = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-t", f"{dur:.2f}", "-shortest", str(out)]
    fit = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:white"
    marks_file = RAW / "marks.json"
    mark = json.loads(marks_file.read_text(encoding="utf-8")).get(str(n)) if marks_file.exists() else None
    if mark:
        # Only the marked stretches are kept. A short take holds its last frame, so nothing is sped up or invented.
        shortened = len(mark["parts"]) > 1
        text = "Sample data  |  agent wait shortened" if shortened else "Sample data"
        width = 610 if shortened else 300
        label = OUT / f"label{n}.png"
        tag = Image.new("RGBA", (width, 56), (0, 0, 0, 0))
        ImageDraw.Draw(tag).rounded_rectangle((0, 0, width - 1, 55), 10, fill=(12, 35, 64, 235))
        ImageDraw.Draw(tag).text((width / 2, 28), text, font=ImageFont.truetype(FONT_BOLD, 28), fill="white", anchor="mm")
        tag.save(label)
        cuts = "".join(f"[0:v]trim=start={a:.2f}:end={b:.2f},setpts=PTS-STARTPTS[p{i}];" for i, (a, b) in enumerate(mark["parts"]))
        joined = "".join(f"[p{i}]" for i in range(len(mark["parts"])))
        graph = f"{cuts}{joined}concat=n={len(mark['parts'])}:v=1:a=0,{fit},tpad=stop_mode=clone:stop_duration=60[v];[v][2:v]overlay=24:{H - 80}[o]"
        subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(RAW / f"{mark['take']}.mp4"), "-i", str(audio), "-i", str(label),
                        "-filter_complex", graph, "-map", "[o]", "-map", "1:a", *common], check=True)
        return out
    img = OUT / f"scene{n}.png"
    if still.exists():
        caption_layer(Image.open(still), said, True).save(img)
    else:
        caption_layer(card("Knew Then", "Built on Forge. AI through Rovo."), said, False).save(img)
    subprocess.run([FFMPEG, "-y", "-v", "error", "-loop", "1", "-i", str(img), "-i", str(audio), *common], check=True)
    return out


def main():
    OUT.mkdir(exist_ok=True)
    RAW.mkdir(exist_ok=True)
    all_scenes = scenes()
    audios = [narrate(s[2]) for s in all_scenes]
    durs = [seconds(a) + 0.5 for a in audios]
    clips = [clip(s[0], s[1], s[2], a, d) for s, a, d in zip(all_scenes, audios, durs)]
    (OUT / "list.txt").write_text("".join(f"file '{c.name}'\n" for c in clips), encoding="utf-8")
    (OUT / "draft.srt").write_text(captions(all_scenes, durs), encoding="utf-8")
    final = OUT / "draft.mp4"
    subprocess.run([FFMPEG, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(OUT / "list.txt"), "-c", "copy", str(final)], cwd=OUT, check=True)
    print(f"{len(clips)} scenes, {sum(durs):.0f} seconds, {final}")


if __name__ == "__main__":
    main()
