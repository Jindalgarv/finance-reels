"""Make the same Hinglish line with several TTS engines. Writes MP3/WAV files to argv[1].
Engines run only when their key is present: GEMINI_API_KEY, SARVAM_API_KEY."""
import asyncio
import base64
import os
import subprocess
import sys
import wave
from pathlib import Path

import requests

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
ROMAN = ("Kya aapko pata hai, aapka paisa kitni jaldi double ho sakta hai? Sirf ek number yaad rakho: bahattar. "
         "Isse kehte hain Rule of 72. Seventy two ko apne yearly return se divide karo, aur jo answer aaye, "
         "utne saal mein aapka paisa roughly double ho jayega. Matlab agar return twelve percent hai, toh sirf chhe saal mein!")
DEVA = ("क्या आपको पता है, आपका पैसा कितनी जल्दी डबल हो सकता है? सिर्फ एक नंबर याद रखो: बहत्तर। "
        "इसे कहते हैं Rule of 72. Seventy two को अपने yearly return से divide करो, और जो answer आए, "
        "उतने साल में आपका पैसा roughly double हो जाएगा। मतलब अगर return twelve percent है, तो सिर्फ छह साल में!")
log = []


async def edge(voice, text, name, rate="+5%", pitch="+0Hz"):
    import edge_tts
    await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(OUT / f"{name}.mp3"))


for voice, text, name in [
    ("hi-IN-MadhurNeural", DEVA, "edge-madhur-male"),
    ("hi-IN-SwaraNeural", DEVA, "edge-swara-female"),
]:
    try:
        asyncio.run(edge(voice, text, name)); log.append(f"{name}: ok")
    except Exception as e:
        log.append(f"{name}: FAILED {e}")

# list multilingual / Indian edge voices for reference
try:
    import edge_tts
    vs = asyncio.run(edge_tts.list_voices())
    log.append("edge voices: " + ", ".join(v["ShortName"] for v in vs if v["Locale"] in ("hi-IN", "en-IN") or "Multilingual" in v["ShortName"]))
except Exception as e:
    log.append(f"voice list failed {e}")

key = os.environ.get("GEMINI_API_KEY")
if key:
    style = ("Read this like an energetic young Indian finance creator on Instagram Reels: warm, confident, "
             "fast-paced, with natural Hinglish flow, a punchy hook, and a little excitement at the end: ")
    for model in ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]:
        for vname in ["Puck", "Kore"]:
            try:
                r = requests.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    headers={"x-goog-api-key": key},
                    json={"contents": [{"parts": [{"text": style + ROMAN}]}],
                          "generationConfig": {"responseModalities": ["AUDIO"],
                                               "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": vname}}}}},
                    timeout=120)
                r.raise_for_status()
                pcm = base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
                wav = OUT / f"gemini-{model.split('-')[1]}-{vname.lower()}.wav"
                with wave.open(str(wav), "wb") as w:
                    w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), str(wav.with_suffix(".mp3"))], check=True)
                wav.unlink()
                log.append(f"gemini {model} {vname}: ok")
            except Exception as e:
                log.append(f"gemini {model} {vname}: FAILED {str(e)[:300]} {getattr(locals().get('r'), 'text', '')[:300]}")

skey = os.environ.get("SARVAM_API_KEY")
if skey:
    for model, speaker in [("bulbul:v3", "shubh"), ("bulbul:v3", "ritu"), ("bulbul:v2", "abhilash"), ("bulbul:v2", "anushka")]:
        try:
            r = requests.post("https://api.sarvam.ai/text-to-speech",
                              headers={"api-subscription-key": skey},
                              json={"text": DEVA, "target_language_code": "hi-IN", "speaker": speaker, "model": model,
                                    "pace": 1.1},
                              timeout=120)
            r.raise_for_status()
            audio = b"".join(base64.b64decode(a) for a in r.json()["audios"])
            wav = OUT / f"sarvam-{model.replace(':', '-')}-{speaker}.wav"
            wav.write_bytes(audio)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), str(wav.with_suffix(".mp3"))], check=True)
            wav.unlink()
            log.append(f"sarvam {model} {speaker}: ok")
        except Exception as e:
            log.append(f"sarvam {model} {speaker}: FAILED {str(e)[:200]} {getattr(locals().get('r'), 'text', '')[:300]}")

(OUT / "log.txt").write_text("\n".join(log))
print("\n".join(log))
