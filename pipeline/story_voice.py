"""Multi-voice audio for one story episode.

Gemini (main): two characters per request (multi-speaker), so an episode with 5 speakers costs 3 requests.
Sarvam bulbul:v3 (backup): one request per line, uses each line's Devanagari text.
Returns one 48 kHz mono WAV per line, in script order."""
import base64
import json
import os
import subprocess
import time
from pathlib import Path

import requests

from tts_engines import _duration, _pcm_to_wav, split_scenes

GEMINI_MODELS = ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]


def _norm(src: Path, dst: Path, tempo: float = 1.0):
    af = "silenceremove=start_periods=1:start_threshold=-40dB:stop_periods=-1:stop_duration=0.4:stop_threshold=-38dB:stop_silence=0.25"
    if tempo != 1.0:
        af += f",atempo={tempo}"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-af", af, "-ar", "48000", "-ac", "1", str(dst)], check=True)


def _gemini(prompt: str, speech_config: dict, log: list) -> bytes:
    key = os.environ["GEMINI_API_KEY"]
    last = None
    for attempt in range(3):
        for model in GEMINI_MODELS:
            r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                              headers={"x-goog-api-key": key},
                              json={"contents": [{"parts": [{"text": prompt}]}],
                                    "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": speech_config}},
                              timeout=180)
            if r.ok:
                j = r.json()
                try:
                    pcm = base64.b64decode(j["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
                    log.append(f"gemini {model}: {j.get('usageMetadata', {}).get('totalTokenCount', 0)} tokens")
                    return pcm
                except (KeyError, IndexError):
                    last = f"{model}: no audio {json.dumps(j)[:200]}"
            else:
                last = f"{model}: {r.status_code} {r.text[:200]}"
                if r.status_code == 429 and "per day" in r.text.lower():
                    raise RuntimeError("Gemini daily quota used up: " + last)
        log.append(f"gemini retry {attempt}: {last}")
        time.sleep(25)
    raise RuntimeError(last)


def gemini_lines(lines: list[dict], cast: dict, work: Path, log: list) -> list[Path]:
    counts: dict[str, int] = {}
    for l in lines:
        counts[l["who"]] = counts.get(l["who"], 0) + 1
    order = sorted(counts, key=lambda w: -counts[w])
    groups = [order[i:i + 2] for i in range(0, len(order), 2)]
    out: dict[int, Path] = {}
    for gi, g in enumerate(groups):
        idx = [i for i, l in enumerate(lines) if l["who"] in g]
        texts = [lines[i]["text"] for i in idx]
        name = {w: w.capitalize() for w in g}
        if len(g) == 2:
            prompt = ("Hinglish audio drama, natural Hindi-English, full emotion, a short pause between lines. "
                      + " ".join(f"{name[w]} is {cast[w]['direction']}." for w in g)
                      + " Perform exactly this script and nothing else:\n\n"
                      + "\n".join(f"{name[lines[i]['who']]}: {lines[i]['text']}" for i in idx))
            sc = {"multiSpeakerVoiceConfig": {"speakerVoiceConfigs": [
                {"speaker": name[w], "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": cast[w]["gemini"]}}} for w in g]}}
        else:
            w = g[0]
            prompt = (f"You are voicing {cast[w]['direction']} in a Hinglish audio drama. Read the lines below with full "
                      "emotion, with a one-second pause between lines. Read exactly these lines and nothing else:\n\n"
                      + "\n\n".join(texts))
            sc = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": cast[w]["gemini"]}}}
        if gi:
            time.sleep(21)  # free tier allows about 3 requests a minute
        wav = work / f"g{gi}.wav"
        _pcm_to_wav(_gemini(prompt, sc, log), wav)
        d = work / f"g{gi}"; d.mkdir(exist_ok=True)
        pieces = split_scenes(wav, texts, d) if len(texts) > 1 else [(wav, _duration(wav))]
        for i, (p, _) in zip(idx, pieces):
            out[i] = work / f"line{i:02d}.wav"
            _norm(p, out[i], tempo=1.08)
    return [out[i] for i in range(len(lines))]


def _to_deva(text: str) -> str:
    """Roman Hinglish -> Devanagari with Sarvam's transliterate API; falls back to the Roman text."""
    try:
        r = requests.post("https://api.sarvam.ai/transliterate",
                          headers={"api-subscription-key": os.environ["SARVAM_API_KEY"]},
                          json={"input": text, "source_language_code": "en-IN", "target_language_code": "hi-IN"},
                          timeout=60)
        if r.ok and r.json().get("transliterated_text"):
            return r.json()["transliterated_text"]
    except requests.RequestException:
        pass
    return text


def sarvam_lines(lines: list[dict], cast: dict, work: Path, log: list) -> list[Path]:
    out = []
    for i, l in enumerate(lines):
        text = l.get("deva") or _to_deva(l["text"])
        r = requests.post("https://api.sarvam.ai/text-to-speech",
                          headers={"api-subscription-key": os.environ["SARVAM_API_KEY"]},
                          json={"text": text, "target_language_code": "hi-IN",
                                "speaker": cast[l["who"]]["sarvam"], "model": "bulbul:v3", "pace": 1.0},
                          timeout=120)
        if not r.ok:
            raise RuntimeError(f"Sarvam line {i}: {r.status_code} {r.text[:200]}")
        raw = work / f"s_raw{i:02d}.wav"
        raw.write_bytes(base64.b64decode(r.json()["audios"][0]))
        p = work / f"line{i:02d}.wav"; _norm(raw, p); out.append(p)
    log.append(f"sarvam: {len(lines)} lines")
    return out


def voice_episode(ep: dict, cast: dict, work: Path, log: list) -> tuple[list[Path], str]:
    work.mkdir(parents=True, exist_ok=True)
    order = [os.environ.get("STORY_TTS") or "gemini", "sarvam"]
    for engine in dict.fromkeys(order):
        try:
            if engine == "gemini" and os.environ.get("GEMINI_API_KEY"):
                return gemini_lines(ep["lines"], cast, work, log), "gemini"
            if engine == "sarvam" and os.environ.get("SARVAM_API_KEY"):
                return sarvam_lines(ep["lines"], cast, work, log), "sarvam"
        except Exception as e:
            log.append(f"{engine} failed: {str(e)[:300]}")
    raise RuntimeError("no voice engine worked: " + " | ".join(log[-3:]))
