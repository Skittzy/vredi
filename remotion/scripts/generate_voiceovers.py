"""Generate per-scene voiceover MP3s and word timings with Edge TTS.

Run from remotion/:  npm run voiceover   (add --force to regenerate existing audio)
Writes public/audio/<scene>.mp3 and src/timing.json (durations + word boundaries).
"""

import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
SCRIPT = ROOT / "src" / "voiceover.json"
TIMING = ROOT / "src" / "timing.json"
TICKS_PER_SECOND = 10_000_000  # Edge TTS offsets are in 100 ns units


def audio_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    )
    return round(float(out.stdout.strip()), 3)


async def synthesize(scene: dict, voice: str, rate: str, force: bool) -> dict:
    mp3 = AUDIO_DIR / f"{scene['id']}.mp3"
    words_file = AUDIO_DIR / f"{scene['id']}.words.json"
    if force or not mp3.exists() or not words_file.exists():
        communicate = edge_tts.Communicate(scene["text"], scene.get("voice", voice), rate=rate, boundary="WordBoundary")
        words = []
        with mp3.open("wb") as audio:
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    audio.write(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    start = chunk["offset"] / TICKS_PER_SECOND
                    words.append({"text": chunk["text"], "start": round(start, 3),
                                  "end": round(start + chunk["duration"] / TICKS_PER_SECOND, 3)})
        words_file.write_text(json.dumps(words, ensure_ascii=False, indent=1))
        print(f"generated {mp3.name} ({len(words)} words)")
    else:
        print(f"skipping {mp3.name} (exists)")
    return {"duration": audio_duration(mp3), "words": json.loads(words_file.read_text())}


async def main() -> None:
    config = json.loads(SCRIPT.read_text())
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    force = "--force" in sys.argv
    timing = {}
    for scene in config["scenes"]:
        timing[scene["id"]] = await synthesize(scene, config["voice"], config.get("rate", "+0%"), force)
    TIMING.write_text(json.dumps(timing, ensure_ascii=False, indent=1))
    total = sum(t["duration"] for t in timing.values())
    print(f"wrote {TIMING.relative_to(ROOT)}; total speech {total:.1f}s")


asyncio.run(main())
