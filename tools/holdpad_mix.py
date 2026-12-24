"""Timeline and sound for the HoldPad reel.
Usage: python tools/holdpad_mix.py <sound effects folder>
Reads content/tech/voice/*.wav; writes public/tech/holdpad-timeline.json and public/tech/holdpad-mix.m4a.
The music is made here from sine waves, so there is no licence to clear."""
import glob
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from tts_engines import estimate_words  # noqa: E402

SFX = Path(sys.argv[1])
SR = 48000
rng = np.random.default_rng(7)
script = json.loads((ROOT / "content/tech/holdpad.json").read_text())
TAIL = dict(hook=.1, hold=.35, volume=1.1, brightness=.8, media=.5, circle=1.0, undo=.7, custom=.9,
            release=.35, about=.45, cta=1.9)


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


# ---- timeline ----
scenes, voices, t = [], [], 0.05
for i, s in enumerate(script["scenes"]):
    wav = ROOT / f"content/tech/voice/{i:02d}-{s['key']}.wav"
    a = load(wav)
    words = [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)}
             for w in estimate_words(wav, s["voiceover"])]
    dur = len(a) / SR
    voices.append((t, a))
    scenes.append({"key": s["key"], "start": round(t, 3), "voiceEnd": round(t + dur, 3),
                   "end": round(t + dur + TAIL[s["key"]], 3), "words": words})
    t += dur + TAIL[s["key"]]
total = t
S = {s["key"]: s for s in scenes}


def word(key, start):
    return next(w["start"] for w in S[key]["words"] if w["text"].lower().startswith(start.lower()))


c = {}
c["flash"] = word("hook", "aise")
c["press"] = word("hold", "Option")
c["padOn"] = c["press"] + .25
c["volLand"] = word("volume", "finger") - .1
c["volPeak"] = S["volume"]["voiceEnd"] + .3
c["volEnd"] = S["volume"]["end"] - .1
c["briLand"] = S["brightness"]["start"] + .25
c["briLow"] = word("brightness", "karo") + .1
c["briEnd"] = S["brightness"]["voiceEnd"] + .35
c["pause"] = word("media", "pause") + .1
c["play"] = word("media", "play") + .15
c["next"] = word("media", "next") + .15
c["circleStart"] = word("circle", "Beech")
c["circleEnd"] = word("circle", "banao") + .35
c["select"] = c["circleEnd"] + .3
c["shutter"] = S["circle"]["voiceEnd"] + .1
c["delete"] = word("undo", "delete")
c["zStart"] = word("undo", "Z") - .1
c["zEnd"] = word("undo", "banao") + .4
c["restore"] = c["zEnd"] + .12
c["nStart"] = word("custom", "N") - .1
c["nEnd"] = word("custom", "banao") + .4
c["notes"] = c["nEnd"] + .2
c["release"] = word("release", "chhodo") + .15
c["about"] = S["about"]["start"] - .1
c["cta"] = S["cta"]["start"]
c["typeStart"] = word("cta", "comment")
c["typeEnd"] = c["typeStart"] + .9
c["send"] = c["typeEnd"] + .2
c["dm"] = word("cta", "link")
c = {k: round(v, 3) for k, v in c.items()}
(ROOT / "public/tech/holdpad-timeline.json").write_text(
    json.dumps({"total": round(total, 3), "scenes": scenes, "cues": c}, indent=1))

# ---- music ----
n = int(total * SR) + SR


def note(f, dur, decay, harm=(1, .35, .12)):
    x = np.arange(int(dur * SR)) / SR
    y = sum(a * np.sin(2 * np.pi * f * (k + 1) * x) for k, a in enumerate(harm))
    return y * np.exp(-x * decay) * np.minimum(1, x / .006)


def song(bpm, chords, pluck):
    out = np.zeros(n)
    beat = 60 / bpm

    def put(at, y, g):
        i = int(at * SR)
        if i < n:
            y = y[: n - i]
            out[i:i + len(y)] += y * g
    midi = lambda m: 440 * 2 ** ((m - 69) / 12)
    b = 0
    while b * beat < total + .5:
        ch = chords[(b // 4) % len(chords)]
        if b % 4 == 0:
            for m in ch:
                put(b * beat, note(midi(m), 3.2, 1.3), .10)
        if b % 2 == 0:
            put(b * beat, note(midi(ch[0] - 24 if ch[0] > 55 else ch[0] - 12), 1.0, 2.5, (1, .2)), .30)
        x = np.arange(int(.25 * SR)) / SR
        put(b * beat, np.sin(2 * np.pi * (48 * x + 9 * (1 - np.exp(-x * 30)) / 3)) * np.exp(-x * 16), .5 if b % 2 == 0 else 0)
        if b % 2 == 1:
            put(b * beat, rng.standard_normal(int(.12 * SR)) * np.exp(-np.arange(int(.12 * SR)) / SR * 38), .10)
        for h in (0, .5):
            z = np.diff(rng.standard_normal(int(.05 * SR) + 1)) * np.exp(-np.arange(int(.05 * SR)) / SR * 90)
            put((b + h) * beat, z, .035)
        for j, h in enumerate(pluck):
            put((b + h) * beat, note(midi(ch[(b * len(pluck) + j) % len(ch)] + 12), .6, 7), .11)
        b += 1
    return out


songA = song(92, [(57, 60, 64, 67), (53, 57, 60, 64), (55, 59, 62, 64), (52, 55, 59, 62)], (.5,))
songB = song(116, [(60, 64, 67, 71), (57, 60, 64, 67), (53, 57, 60, 64), (55, 59, 62, 65)], (0, .5))
tt = np.arange(n) / SR
music = np.where(tt < c["next"], songA, songB)
music *= 1.9 / np.abs(music).max()

vol = np.interp(tt, [0, c["volLand"], c["volPeak"], c["volPeak"] + .15, c["volEnd"]], [.38, .38, .92, .92, .62])
in_slide = (tt >= c["volLand"]) & (tt < S["volume"]["end"])
gain = np.full(n, .17)
gain[in_slide] = (.08 + .62 * vol ** 2)[in_slide]
gain[(tt >= c["pause"]) & (tt < c["play"])] = 0
hot = ((tt >= c["play"]) & (tt < S["media"]["end"]))
gain[hot] = .3
fade = int(.03 * SR)
gain = np.convolve(np.pad(gain, fade, mode="edge"), np.ones(2 * fade + 1) / (2 * fade + 1), "valid")
gain *= np.clip((total - tt) / .9, 0, 1)

# ---- voice, with the music pushed down under it ----
voice = np.zeros(n)
for at, a in voices:
    i = int(at * SR)
    voice[i:i + len(a)] += a
voice *= .8 / np.abs(voice).max()
hop = 480
env = np.sqrt(np.add.reduceat(voice ** 2, np.arange(0, n, hop)) / hop)
env = np.convolve(env, np.ones(25) / 25, "same")
duck = 1 - .45 * np.clip(env / .08, 0, 1)
music *= gain * np.interp(tt, np.arange(len(env)) * hop / SR, duck)

# ---- effects ----
fx = np.zeros(n)


def sfx(name, at, g=.5):
    f = glob.glob(str(SFX / f"*__{name}*.wav"))[0]
    a = load(f)
    a = a / max(np.abs(a).max(), 1e-6)
    i = max(0, int(at * SR))
    a = a[: n - i]
    fx[i:i + len(a)] += a * g


sfx("03_code_spotlight", c["flash"], .35)
sfx("01_ceramic", c["press"], .6)
sfx("01_soft_wooden", c["padOn"], .4)
for lo, hi in ((c["volLand"], c["volEnd"]), (c["briLand"], c["briEnd"])):
    for x in np.arange(lo + .1, hi, .13):
        sfx("02_braun", x, .13)
for k in ("pause", "play", "next"):
    sfx("01_soft_wooden", c[k], .5)
sfx("03_code_spotlight", c["circleStart"], .3)
sfx("02_teenage", c["circleEnd"], .28)
sfx("04_camera", c["shutter"], .7)
sfx("03_soft_analog", c["delete"], .3)
sfx("03_code_spotlight", c["zStart"], .25)
sfx("02_water", c["restore"], .5)
sfx("03_code_spotlight", c["nStart"], .25)
sfx("03_double", c["notes"], .45)
sfx("01_ceramic", c["release"], .5)
sfx("01_silk", c["about"] - .05, .35)
sfx("01_clean_keynote", c["about"] + .15, .5)
sfx("01_warm_glass", c["about"] + .2, .25)
sfx("02_warm_paper", c["cta"] - .1, .3)
for x in np.linspace(c["typeStart"], c["typeEnd"], 7):
    sfx("01_ceramic", x, .22)
sfx("01_soft_wooden", c["send"], .5)
sfx("04_minimal", c["dm"], .35)

mix = np.tanh((voice + music + fx) * .95)[: int(total * SR)]
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                      "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", str(SR), "-ac", "2", "-c:a", "aac", "-b:a", "192k",
                      str(ROOT / "public/tech/holdpad-mix.m4a")], stdin=subprocess.PIPE)
p.communicate(mix.astype(np.float32).tobytes())
rms = lambda x, a, b: 20 * np.log10(np.sqrt((x[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print("total", round(total, 2), "s;", c)
print("voice/music dB in hook:", rms(voice, .1, 3), rms(music, .1, 3), "music at volume peak:", rms(music, c["volPeak"] - .1, c["volPeak"] + .3))
