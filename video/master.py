"""Masters the rendered film's sound to web loudness; the picture is copied untouched.

Usage: py -3.13 video/master.py [render name] [output name]     Default: out/film.mp4 to out/film-final.mp4
"""
import subprocess
import sys
from pathlib import Path

from build import FFMPEG

OUT = Path(__file__).resolve().parent / "out"
name, final = (sys.argv[1:] + ["film", "film-final"][len(sys.argv) - 1:])[:2]
subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(OUT / f"{name}.mp4"), "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=7", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", str(OUT / f"{final}.mp4")], check=True)
print("mastered")
