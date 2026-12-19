"""Whole-script TTS engines for Hinglish (Gemini, Sarvam) plus scene splitting and word timing.

Free Gemini TTS allows only ~10 requests a day, so each reel is voiced in ONE request and the
audio is then split into scenes at the pauses nearest to where each scene's text should end.
Word timings are estimated within each scene from character lengths (these engines return none).
"""
import base64
import os
import re
import subprocess
import wave
from pathlib import Path

import requests

GEMINI_STYLE = (
    "You are an energetic, friendly young Indian finance creator recording an Instagram Reel in Hinglish. "
    "Speak naturally like talking to a friend: confident, warm, slightly fast, with a punchy excited hook "
    "at the start, clear emphasis on the numbers, short natural pauses between ideas, and an upbeat ending. "
    "Read exactly this text and nothing else:\n\n"
)


def _pcm_to_wav(pcm: bytes, path: Path, rate=24000):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)


def gemini_tts(text: str, out_wav: Path, cfg: dict) -> None:
    key = os.environ["GEMINI_API_KEY"]
    last = None
    for model in cfg.get("gemini_models", ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]):
        r = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": key},
            json={"contents": [{"parts": [{"text": GEMINI_STYLE + text}]}],
                  "generationConfig": {"responseModalities": ["AUDIO"],
                                       "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": os.environ.get("TTS_VOICE") or cfg.get("gemini_voice", "Puck")}}}}},
            timeout=180)
        if r.ok:
            try:
                data = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
                _pcm_to_wav(base64.b64decode(data), out_wav)
                return
            except (KeyError, IndexError) as e:
                last = f"{model}: bad response {e}"
        else:
            last = f"{model}: {r.status_code} {r.text[:300]}"
    raise RuntimeError(f"Gemini TTS failed: {last}")


def sarvam_tts(text: str, out_wav: Path, cfg: dict) -> None:
    r = requests.post(
        "https://api.sarvam.ai/text-to-speech",
        headers={"api-subscription-key": os.environ["SARVAM_API_KEY"]},
        json={"text": text, "target_language_code": "hi-IN", "speaker": os.environ.get("TTS_VOICE") or cfg.get("sarvam_speaker", "shubh"),
              "model": cfg.get("sarvam_model", "bulbul:v3"), "pace": cfg.get("sarvam_pace", 1.1)},
        timeout=180)
    if not r.ok:
        raise RuntimeError(f"Sarvam TTS failed: {r.status_code} {r.text[:300]}")
    parts = [base64.b64decode(a) for a in r.json()["audios"]]
    if len(parts) == 1:
        out_wav.write_bytes(parts[0])
        return
    tmp = []
    for i, p in enumerate(parts):
        f = out_wav.with_name(f"{out_wav.stem}_{i}.wav"); f.write_bytes(p); tmp.append(f)
    lst = out_wav.with_suffix(".txt"); lst.write_text("".join(f"file '{f}'\n" for f in tmp))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), str(out_wav)], check=True)


def _duration(p: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                                capture_output=True, text=True, check=True).stdout)


def _silences(p: Path) -> list[tuple[float, float]]:
    err = subprocess.run(["ffmpeg", "-i", str(p), "-af", "silencedetect=noise=-32dB:d=0.18", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", err)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", err)]
    return list(zip(starts, ends))


def _weight(text: str) -> float:
    return len(text) + 6 * len(re.findall(r"[.,!?;:]", text))


def _envelope(p: Path, sr=16000, hop=0.02):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    n = int(sr * hop)
    frames = x[: len(x) // n * n].reshape(-1, n)
    db = 20 * np.log10(np.sqrt((frames ** 2).mean(axis=1)) + 1e-6)
    return db, hop


def split_scenes(full_wav: Path, texts: list[str], out_dir: Path) -> list[tuple[Path, float]]:
    """Cut full_wav into one MP3 per scene text at the quietest moment near each expected boundary."""
    import numpy as np
    total = _duration(full_wav)
    db, hop = _envelope(full_wav)
    loud = np.where(db > db.max() - 35)[0]
    speech_start = loud[0] * hop if len(loud) else 0.0
    speech_end = (loud[-1] + 1) * hop if len(loud) else total
    # smooth so a cut lands in a pause, not between two syllables
    k = 5
    sm = np.convolve(db, np.ones(k) / k, mode="same")
    weights = [_weight(t) for t in texts]
    cuts, acc, last = [], 0, speech_start
    for i, w in enumerate(weights[:-1]):
        acc += w
        target = speech_start + acc / sum(weights) * (speech_end - speech_start)
        lo = max(last + 0.5, target - 1.2)
        hi = min(speech_end - 0.5 * (len(weights) - 1 - i), target + 1.2)
        if hi <= lo:
            cut = max(last + 0.3, min(target, speech_end - 0.3))
        else:
            a, b = int(lo / hop), int(hi / hop)
            seg = sm[a:b]
            # quietest frame, lightly biased toward the expected position
            pos = np.arange(a, b) * hop
            score = seg + 4 * np.abs(pos - target)
            cut = float(pos[int(np.argmin(score))]) + hop / 2
        cuts.append(cut); last = cut
    bounds = [0.0] + cuts + [total]
    out = []
    for i in range(len(texts)):
        mp3 = out_dir / f"s{i}.mp3"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(full_wav), "-ss", f"{bounds[i]:.3f}",
                        "-to", f"{bounds[i+1]:.3f}", "-ar", "48000", "-b:a", "192k", str(mp3)], check=True)
        out.append((mp3, _duration(mp3)))
    return out


def estimate_words(mp3: Path, text: str) -> list[dict]:
    """Spread the scene's words over its speech region by character weight."""
    dur = _duration(mp3)
    sil = _silences(mp3)
    start = sil[0][1] if sil and sil[0][0] < 0.05 else 0.0
    end = sil[-1][0] if sil and sil[-1][1] >= dur - 0.05 else dur
    toks = text.split()
    ws = [len(t) + 2 + (4 if re.search(r"[.,!?;:]$", t) else 0) for t in toks]
    tot, t, words = sum(ws) or 1, start, []
    for tok, w in zip(toks, ws):
        d = (end - start) * w / tot
        words.append({"text": tok, "start": round(t, 3), "end": round(t + d * 0.92, 3)})
        t += d
    return words
