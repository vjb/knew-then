"""Masters the rendered film's sound to web loudness; the picture is copied untouched.

Usage: py -3.13 video/master.py     Output: out/film-final.mp4
"""
import subprocess
from pathlib import Path

from build import FFMPEG

OUT = Path(__file__).resolve().parent / "out"
subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(OUT / "film.mp4"), "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=7", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", str(OUT / "film-final.mp4")], check=True)
print("mastered")
