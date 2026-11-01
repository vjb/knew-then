"""Makes voice samples for vjb to choose from, and a first music test. Prints no key.

Usage: py -3.13 video/sound_tests.py
Output: audio/samples/
"""
import json
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "audio" / "samples"
ENV = HERE.parent.parent / "studio" / ".env"
LINE = ("This team moved checkout to a cheaper payment gateway. Three months later, it charged three thousand customers twice. "
        "Today, the approval looks careless. But is that fair?")
VOICES = {} and {
    "george-warm-storyteller": "JBFqnCBsd6RMkjVDRZzb",
    "matilda-professional": "XrExE9yKIg1WjnnlVkGX",
    "will-relaxed": "bIHbv24MWmeRgasZH58o",
    "river-neutral": "SAz9YHcvj6GT2YYXdXww",
}
MUSIC = ("Instrumental underscore for a thoughtful documentary-style product film, about 75 BPM. Starts sparse and tense: "
         "soft felt piano, low warm pads, a quiet pulse. Stays understated, leaving room for a voice. Around the two-thirds point "
         "it gently lifts, becoming hopeful with warmer chords and light strings, and resolves calmly. No vocals, no drums.")


def key():
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("ELEVEN_LABS_API_KEY="):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise SystemExit("no key")


def post(url, body, out):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"xi-api-key": key(), "Content-Type": "application/json", "User-Agent": "curl/8"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            out.write_bytes(r.read())
        print("ok", out.name, out.stat().st_size)
    except urllib.error.HTTPError as e:
        print("FAILED", out.name, e.code, e.read()[:300].decode(errors="replace"))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, vid in VOICES.items():
        post(f"https://api.elevenlabs.io/v1/text-to-speech/{vid}?output_format=mp3_44100_128", {"text": LINE, "model_id": "eleven_multilingual_v2"}, OUT / f"voice-{name}.mp3")
    post("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {"prompt": MUSIC, "music_length_ms": 150000, "force_instrumental": True}, OUT / "music-test.mp3")


if __name__ == "__main__":
    main()
