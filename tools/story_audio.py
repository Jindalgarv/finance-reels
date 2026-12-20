"""Render one story episode as multi-voice audio with Gemini and/or Sarvam.
Usage: python tools/story_audio.py <episode.json> <cast.json> <out_dir> [gemini,sarvam]
Gemini: one call per character (all their lines, split on pauses). Sarvam: one call per line."""
import base64
import json
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import requests  # noqa: E402
from tts_engines import _pcm_to_wav, split_scenes, _duration  # noqa: E402

ep = json.loads(Path(sys.argv[1]).read_text())
cast = json.loads(Path(sys.argv[2]).read_text())
OUT = Path(sys.argv[3]); OUT.mkdir(parents=True, exist_ok=True)
engines = (sys.argv[4] if len(sys.argv) > 4 else "gemini,sarvam").split(",")
lines = ep["lines"]
ONLY = os.environ.get("ONLY_WHO")  # e.g. riya
ALT = [v for v in os.environ.get("ALT_VOICES", "").split(",") if v]
log = [f"episode {ep['episode']}: {len(lines)} lines, {sum(len(l['text'].split()) for l in lines)} words, "
       f"{sum(len(l['deva']) for l in lines)} Devanagari chars"]
GAP = 0.35


def assemble(parts: list[Path], name: str):
    sil = OUT / "gap.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=mono",
                    "-t", str(GAP), str(sil)], check=True)
    seq = []
    for p in parts:
        seq += [p, sil]
    lst = OUT / f"{name}.txt"
    lst.write_text("".join(f"file '{p.resolve()}'\n" for p in seq))
    mp3 = OUT / f"{name}.mp3"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
                    "-af", "aresample=48000,silenceremove=stop_periods=-1:stop_duration=0.4:stop_threshold=-38dB:stop_silence=0.3," + os.environ.get("TEMPO", "atempo=1.0,") + "loudnorm=I=-16:TP=-1.5", "-ac", "1", "-b:a", "160k", str(mp3)], check=True)
    log.append(f"{name}: {_duration(mp3):.1f}s")


def norm(src: Path, dst: Path):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ar", "48000", "-ac", "1", str(dst)], check=True)


def gemini_call(key, prompt, speech_config):
    last = None
    for attempt in range(3):
        for model in ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]:
            r = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key},
                json={"contents": [{"parts": [{"text": prompt}]}],
                      "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": speech_config}},
                timeout=180)
            if r.ok:
                j = r.json()
                try:
                    pcm = base64.b64decode(j["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
                    return pcm, j.get("usageMetadata", {}).get("totalTokenCount", 0), model
                except (KeyError, IndexError):
                    last = f"{model}: no audio {json.dumps(j)[:300]}"
            else:
                last = f"{model}: {r.status_code} {r.text[:200]}"
                if r.status_code == 429 and "quota" in r.text.lower() and "day" in r.text.lower():
                    raise RuntimeError(last)
        log.append(f"gemini attempt {attempt}: {last}")
        time.sleep(25)
    raise RuntimeError(last)


def gemini_pairs(key):
    """Two characters per request (Gemini multi-speaker). Requests = ceil(speakers / 2)."""
    counts = {}
    for l in lines:
        counts[l["who"]] = counts.get(l["who"], 0) + 1
    order = sorted(counts, key=lambda w: -counts[w])
    groups = [order[i:i + 2] for i in range(0, len(order), 2)]
    seg, tokens = {}, 0
    for g in groups:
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
            prompt = (f"You are voicing {cast[w]['direction']} in a Hinglish audio drama. Read the lines below with full emotion, "
                      "with a one-second pause between lines. Read exactly these lines and nothing else:\n\n" + "\n\n".join(texts))
            sc = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": cast[w]["gemini"]}}}
        pcm, t, model = gemini_call(key, prompt, sc)
        tokens += t
        tag = "+".join(g)
        wav = OUT / f"g_{tag}.wav"; _pcm_to_wav(pcm, wav)
        d = OUT / f"g_{tag}"; d.mkdir(exist_ok=True)
        pieces = split_scenes(wav, texts, d) if len(texts) > 1 else [(wav, _duration(wav))]
        for i, (p, _) in zip(idx, pieces):
            seg[i] = OUT / f"g_line{i:02d}.wav"; norm(p, seg[i])
        log.append(f"gemini pair {tag}: ok, {len(texts)} lines, {t} tokens, {model}")
        time.sleep(21)
    return seg, tokens, len(groups)


if ONLY and ALT and os.environ.get("GEMINI_API_KEY"):
    texts = [l["text"] for l in lines if l["who"] == ONLY]
    for v in ALT:
        prompt = (f"You are voicing {cast[ONLY]['direction']} in a Hinglish audio drama. Read these lines with full emotion, "
                  "with a one-second pause between them. Read exactly these lines and nothing else:\n\n" + "\n\n".join(texts))
        r = requests.post("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:generateContent",
                          headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
                          json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseModalities": ["AUDIO"],
                                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": v}}}}}, timeout=180)
        try:
            wav = OUT / f"{ONLY}-{v}.wav"
            _pcm_to_wav(base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]), wav)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), str(wav.with_suffix(".mp3"))], check=True)
            log.append(f"{ONLY} {v}: ok")
        except Exception as e:
            log.append(f"{ONLY} {v}: FAILED {r.status_code} {r.text[:300]}")
        time.sleep(21)

if "pairs" in engines and os.environ.get("GEMINI_API_KEY"):
    try:
        seg, tokens, n = gemini_pairs(os.environ["GEMINI_API_KEY"])
        os.environ["TEMPO"] = "atempo=1.08,"
        assemble([seg[i] for i in range(len(lines))], f"{ep['story']}-ep{ep['episode']:02d}-gemini-pairs")
        log.append(f"gemini pairs: {n} requests, {tokens} tokens")
    except Exception as e:
        log.append(f"gemini pairs FAILED: {str(e)[:300]}")

if "gemini" in engines and os.environ.get("GEMINI_API_KEY"):
    key = os.environ["GEMINI_API_KEY"]
    seg = {}
    tokens = 0
    try:
        for who in dict.fromkeys(l["who"] for l in lines):
            idx = [i for i, l in enumerate(lines) if l["who"] == who]
            texts = [lines[i]["text"] for i in idx]
            prompt = (f"You are voicing {cast[who]['direction']} in a Hinglish audio drama. "
                      f"Read the {len(texts)} lines below with full emotion, in natural Hindi-English, "
                      "and leave a clear one-second pause between lines. Read exactly these lines and nothing else:\n\n"
                      + "\n\n".join(texts))
            for attempt in range(3):
                r = None
                for model in ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]:
                    r = requests.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                        headers={"x-goog-api-key": key},
                        json={"contents": [{"parts": [{"text": prompt}]}],
                              "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {
                                  "prebuiltVoiceConfig": {"voiceName": cast[who]["gemini"]}}}}},
                        timeout=180)
                    if r.ok:
                        break
                if r.ok:
                    break
                log.append(f"gemini {who} attempt {attempt}: {r.status_code} {r.text[:200]}")
                time.sleep(25)
            r.raise_for_status()
            j = r.json()
            tokens += j.get("usageMetadata", {}).get("totalTokenCount", 0)
            wav = OUT / f"g_{who}.wav"
            try:
                pcm = base64.b64decode(j["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            except (KeyError, IndexError):
                raise RuntimeError(f"{who}: no audio, response {json.dumps(j)[:400]}")
            _pcm_to_wav(pcm, wav)
            d = OUT / f"g_{who}"; d.mkdir(exist_ok=True)
            pieces = split_scenes(wav, texts, d) if len(texts) > 1 else [(wav, _duration(wav))]
            for i, (p, _) in zip(idx, pieces):
                seg[i] = OUT / f"g_line{i:02d}.wav"; norm(p, seg[i])
            log.append(f"gemini {who} ({cast[who]['gemini']}): ok, {len(texts)} lines, model {model}")
            time.sleep(21)  # free tier is about 3 requests per minute
        assemble([seg[i] for i in range(len(lines))], f"dobara-ep01-gemini")
        log.append(f"gemini total tokens: {tokens}")
    except Exception as e:
        log.append(f"gemini FAILED: {str(e)[:300]}")

if "sarvam" in engines and os.environ.get("SARVAM_API_KEY"):
    try:
        parts = []
        for i, l in enumerate(lines):
            r = requests.post("https://api.sarvam.ai/text-to-speech",
                              headers={"api-subscription-key": os.environ["SARVAM_API_KEY"]},
                              json={"text": l["deva"], "target_language_code": "hi-IN", "speaker": cast[l["who"]]["sarvam"],
                                    "model": "bulbul:v3", "pace": 1.0},
                              timeout=120)
            if not r.ok:
                raise RuntimeError(f"line {i} {l['who']}: {r.status_code} {r.text[:200]}")
            raw = OUT / f"s_raw{i:02d}.wav"
            raw.write_bytes(b"".join(base64.b64decode(a) for a in r.json()["audios"][:1]))
            p = OUT / f"s_line{i:02d}.wav"; norm(raw, p); parts.append(p)
        assemble(parts, "dobara-ep01-sarvam")
        log.append("sarvam: ok, speakers " + ", ".join(f"{k}={v['sarvam']}" for k, v in cast.items()))
    except Exception as e:
        log.append(f"sarvam FAILED: {str(e)[:300]}")

(OUT / "story-audio.log").write_text("\n".join(log) + "\n")
print("\n".join(log))
for f in OUT.iterdir():
    if f.suffix in (".wav", ".txt") or f.is_dir():
        subprocess.run(["rm", "-rf", str(f)])
