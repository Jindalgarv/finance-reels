"""Voice a two-person tech reel with Gemini 3.8 Flash TTS and time every word.
Usage: python tools/tech_dialogue.py <script.json> <out dir> <first speaker voice>:<second speaker voice> [...]
Voices follow the order of "speakers" in the script. One request per voice pair. The story channel uses Gemini 3.1 and 2.5; limits are counted per model."""
import base64
import json
import os
import sys
import time
import wave
from pathlib import Path

import numpy as np
import requests
from faster_whisper import WhisperModel

MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]
script = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
whisper = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
report = {}
for n, pair in enumerate(sys.argv[3:]):
    voices = dict(zip(script["speakers"], pair.split(":")))
    if n:
        time.sleep(21)
    body = {
        "contents": [{"role": "user", "parts": [
            {"text": l.get("tag", "") + l["deva"], "speech_metadata": {"speaker": l["who"], "style": l["style"]}}
            for l in script["lines"]]}],
        "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"multiSpeakerVoiceConfig": {
            "speakerVoiceConfigs": [{"speaker": w, "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": v}}}
                                    for w, v in voices.items()]}}}}
    name = pair.replace(":", "-").lower()
    if name in report:  # the same pair again = another take
        name += f"-{n + 1}"
    wav = out / f"{name}.wav"
    kept = wav.exists()  # recorded before: only time its words again
    for model in [] if kept else MODELS:
        r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                          headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]}, json=body, timeout=240)
        if r.ok:
            break
        report[f"{name} {model}"] = f"{r.status_code} {r.text[:400]}"
    if not kept and not r.ok:
        continue
    data = b"" if kept else base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
    if kept:
        model = "kept"
    elif data[:4] == b"RIFF":
        wav.write_bytes(data)
    else:
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(data)
    with wave.open(str(wav)) as w:
        rate = w.getframerate()
        pcm = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels())[:, 0] / 32768
    audio = np.interp(np.arange(0, len(pcm) / rate, 1 / 16000), np.arange(len(pcm)) / rate, pcm).astype(np.float32)
    # one stretch of speech at a time: over the whole take the recogniser sometimes skips lines
    hop = 160
    db = 20 * np.log10(np.sqrt(np.add.reduceat(audio ** 2, np.arange(0, len(audio), hop)) / hop) + 1e-6)
    db = np.convolve(db, np.ones(5) / 5, "same")
    cuts, i = [0], 0
    while i < len(db):
        j = i
        while j < len(db) and db[j] < -38:
            j += 1
        if j - i > 16 and (i + j) // 2 - cuts[-1] > 120:
            cuts.append((i + j) // 2)
        i = max(j, i + 1)
    cuts.append(len(db))
    words = []
    for a, b in zip(cuts, cuts[1:]):
        part = np.concatenate([np.zeros(4800, np.float32), audio[a * hop:b * hop], np.zeros(8000, np.float32)])
        segs, _ = whisper.transcribe(part, language="hi", word_timestamps=True, vad_filter=False, condition_on_previous_text=False,
                                     initial_prompt=" ".join(l["deva"] for l in script["lines"])[:400])
        words.append([[w.word.strip(), round(w.start - .3 + a / 100, 2), round(w.end - .3 + a / 100, 2)] for s in segs for w in s.words])
    report[name] = {"model": model, "parts": words, "words": sum(words, [])}
(out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
