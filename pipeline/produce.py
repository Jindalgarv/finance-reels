"""Turn a reel script JSON into a rendered MP4.

Steps: voice per scene (edge-tts, with word timings) -> images (Cloudflare Workers AI
Flux schnell) -> Remotion props -> Remotion render.

Usage: python pipeline/produce.py content/queue/X.json [--mock] [--out out/X.mp4]
  --mock  skip network: silent audio with estimated word timings and gradient images
          (used for local tests where the voice/image services are unreachable)
"""
import argparse
import asyncio
import base64
import os
import random
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import requests

from common import OUT, PUBLIC, ROOT, load_config, media_duration, read_json, write_json
from tts_engines import estimate_words, gemini_tts, sarvam_tts, split_scenes


# ---------------- Voice ----------------

async def _tts_edge(text: str, voice: str, rate: str, mp3: Path) -> list[dict]:
    import edge_tts

    comm = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    words = []
    with open(mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                words.append({"text": chunk["text"], "start": start, "end": start + chunk["duration"] / 1e7})
    return words


def tts(text: str, mp3: Path, cfg: dict, mock: bool) -> list[dict]:
    if mock:
        return _tts_mock(text, mp3)
    last_err = None
    for voice in [cfg["voice"], cfg["backup_voice"]]:
        for attempt in range(3):
            try:
                words = asyncio.run(_tts_edge(text, voice, cfg["voice_rate"], mp3))
                if mp3.stat().st_size > 1000:
                    return words
            except Exception as e:  # network hiccups happen; retry
                last_err = e
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"TTS failed: {last_err}")


def _tts_mock(text: str, mp3: Path) -> list[dict]:
    toks = text.split()
    per = 0.36
    dur = max(len(toks) * per, 1.0)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
         "-t", f"{dur:.2f}", "-q:a", "9", str(mp3)],
        check=True,
    )
    return [{"text": t, "start": i * per, "end": (i + 1) * per} for i, t in enumerate(toks)]


def clean_words(words: list[dict], text: str) -> list[dict]:
    """edge-tts word text drops punctuation; re-attach it from the script so captions read well."""
    toks = text.split()
    norm = lambda x: re.sub(r"[^\w]", "", x).lower()
    out, j = [], 0
    for w in words:
        nw = norm(w["text"])
        for k in range(j, min(j + 3, len(toks))):
            nt = norm(toks[k])
            if nw and nt and (nt.startswith(nw) or nw.startswith(nt)):
                out.append({**w, "text": toks[k]})
                j = k + 1
                break
        else:
            out.append(w)
    return out


def whole_script_voice(data: dict, texts: list[str], work: Path, cfg: dict, mock: bool):
    """Gemini or Sarvam voice for the whole script in one request, split per scene.
    Returns [(mp3, duration)] or None to fall back to per-scene edge-tts."""
    if mock:
        return None
    engine0 = os.environ.get("TTS_ENGINE") or cfg.get("tts_engine", "edge")
    order = [engine0] + [e for e in cfg.get("tts_fallbacks", []) if e != engine0]
    full = work / "voice_full.wav"
    for engine in order:
        try:
            if engine == "gemini" and os.environ.get("GEMINI_API_KEY"):
                gemini_tts("\n".join(texts), full, cfg)
            elif engine == "sarvam" and os.environ.get("SARVAM_API_KEY"):
                deva = [s.get("voiceover_deva") or s["voiceover"] for s in data["scenes"]]
                sarvam_tts("\n".join(deva), full, cfg)
            elif engine == "edge":
                return None
            else:
                continue
            print(f"voice engine: {engine}", flush=True)
            return split_scenes(full, texts, work)
        except Exception as e:
            print(f"voice engine {engine} failed: {e}", flush=True)
    return None


# ---------------- Images ----------------

def image_key(prompt: str, cfg: dict) -> str:
    import hashlib
    return hashlib.sha1(f"{cfg['image_model']}|{prompt}|{cfg['image_style']}".encode()).hexdigest()[:20] + ".jpg"


def image_cloudflare(prompt: str, dest: Path, cfg: dict) -> None:
    """Uses IMAGE_CACHE (filled early each UTC day by prepare_images.py, right after the
    Cloudflare free quota resets) before calling the API, and stores new images there."""
    cache = Path(os.environ["IMAGE_CACHE"]) if os.environ.get("IMAGE_CACHE") else None
    if cache and (cache / image_key(prompt, cfg)).exists():
        shutil.copy(cache / image_key(prompt, cfg), dest)
        return
    _image_cloudflare_api(prompt, dest, cfg)
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
        shutil.copy(dest, cache / image_key(prompt, cfg))


def _image_cloudflare_api(prompt: str, dest: Path, cfg: dict) -> None:
    acct, token = os.environ["CF_ACCOUNT_ID"], os.environ["CF_API_TOKEN"]
    url = f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/run/{cfg['image_model']}"
    full = f"{prompt}. Style: {cfg['image_style']}"
    last = None
    for attempt in range(3):
        r = requests.post(
            url,
            headers={"Authorization": f"Bearer {token}"},
            json={"prompt": full[:2000], "steps": 6},
            timeout=120,
        )
        if r.ok:
            img = r.json().get("result", {}).get("image")
            if img:
                dest.write_bytes(base64.b64decode(img))
                return
        last = f"{r.status_code} {r.text[:300]}"
        time.sleep(3 + attempt * 5)
    raise RuntimeError(f"image generation failed: {last}")


# ---------------- Build props + render ----------------

def build(script_path: Path, mock: bool, out_mp4: Path | None) -> Path:
    cfg = load_config()
    data = read_json(script_path)
    rid = data["id"]
    rel = Path("build") / rid
    work = PUBLIC / rel
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)

    use_images = bool(not mock and os.environ.get("CF_ACCOUNT_ID") and os.environ.get("CF_API_TOKEN"))
    print(f"images enabled: {use_images}", flush=True)
    img_report = []
    scenes = []
    texts = [s["voiceover"].strip() for s in data["scenes"]]
    voiced = whole_script_voice(data, texts, work, cfg, mock)
    for i, s in enumerate(data["scenes"]):
        vo = texts[i]
        if voiced:
            mp3, dur = voiced[i]
            words = estimate_words(mp3, vo)
        else:
            mp3 = work / f"s{i}.mp3"
            words = clean_words(tts(vo, mp3, cfg, mock), vo)
            dur = media_duration(mp3)
        v = s["visual"]
        if v["type"] == "image":
            visual = {"type": "gradient"}
            if use_images:
                jpg = work / f"s{i}.jpg"
                try:
                    image_cloudflare(v["prompt"], jpg, cfg)
                    visual = {"type": "image", "src": str(rel / jpg.name)}
                    img_report.append(f"scene {i}: ok ({jpg.stat().st_size} bytes)")
                except Exception as e:  # fall back to gradient rather than failing the reel
                    img_report.append(f"scene {i}: FAILED {e}")
        else:
            visual = v
        scenes.append({
            "audio": str(rel / mp3.name),
            "durationSec": round(dur, 3),
            "words": words,
            "onscreen": s.get("onscreen"),
            "visual": visual,
        })

    props = {
        "id": rid,
        "title": data["title"],
        "handle": cfg["handle"],
        "disclaimer": cfg["disclaimer"],
        "music": "music/bg.mp3" if (PUBLIC / "music" / "bg.mp3").exists() else None,
        "scenes": scenes,
    }
    print("image report:\n  " + "\n  ".join(img_report or ["no image scenes"]), flush=True)
    (OUT).mkdir(parents=True, exist_ok=True)
    (OUT / "image-report.txt").write_text("\n".join(img_report))
    props_path = work / "props.json"
    write_json(props_path, props)

    out_mp4 = out_mp4 or (OUT / f"{rid}.mp4")
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["npx", "remotion", "render", "remotion/index.ts", "Reel", str(out_mp4),
           f"--props={props_path}", "--log=error", "--codec=h264", "--crf=20", "--audio-bitrate=192k"]
    if os.environ.get("REMOTION_BROWSER"):
        cmd.append(f"--browser-executable={os.environ['REMOTION_BROWSER']}")
    subprocess.run(cmd, cwd=ROOT, check=True)
    return out_mp4


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("script")
    ap.add_argument("--mock", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args()
    p = build(Path(a.script), a.mock, Path(a.out) if a.out else None)
    print(f"rendered {p}")
