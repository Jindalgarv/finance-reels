"""Timeline and sound for the second MacTap reel (the talking palm rest).
Usage: python tools/mactap_v2_mix.py <take name> <sound effects folder>
Tightens the pauses in the recorded dialogue, times every word, then mixes voice, music and effects.
Writes public/tech/mactap-v2.json and public/tech/mactap-v2.m4a. The music is made here from scratch."""
import glob
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TAKE, SFX = sys.argv[1], Path(sys.argv[2])
SR, FPS, TEMPO = 48000, 30, 1.0
rng = np.random.default_rng(3)
script = json.loads((ROOT / "content/tech/mactap-v2.json").read_text())
report = json.loads((ROOT / "content/tech/voice-mactap-v2/report.json").read_text())[TAKE]


def load(path, af="anull"):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-af", af, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


take = load(ROOT / f"content/tech/voice-mactap-v2/{TAKE}.wav")
HOP = SR // 100
db = 20 * np.log10(np.sqrt(np.add.reduceat(take ** 2, np.arange(0, len(take), HOP)) / HOP) + 1e-6)
db = np.convolve(db, np.ones(3) / 3, "same")

# ---- which heard words belong to which line ----
heard = []
for w, a, b in report["words"]:
    if heard and w == "है?" and heard[-1][0] == "मैं":
        heard[-1][2] = b  # a long "Main!" was heard as two words
    else:
        heard.append([w, a, b])
tokens = [l["text"].split() for l in script["lines"]]
assert len(heard) == sum(map(len, tokens)), (len(heard), sum(map(len, tokens)))

lines, k = [], 0
for tk in tokens:
    lines.append(heard[k:k + len(tk)]); k += len(tk)
# cut between lines at the quietest moment around the boundary
cuts = [0.0]
for a, b in zip(lines, lines[1:]):
    lo, hi = int((a[-1][1] + .22) * 100), int((b[0][1] + .12) * 100)
    cuts.append((lo + int(np.argmin(db[lo:hi]))) / 100)
cuts.append(len(take) / SR)

GAP = {1: .06, 4: .3, 5: .22, 6: .08, 8: .35, 10: .1, 11: .08, 12: .3}  # pause before line n
out, spans, words, pos = [], [], [], .06
for n, (tk, hw) in enumerate(zip(tokens, lines)):
    i0, i1 = int(cuts[n] * 100), int(cuts[n + 1] * 100)
    loud = np.where(db[i0:i1] > -40)[0]
    i0, i1 = i0 + max(0, loud[0] - 3), i0 + min(i1 - i0, loud[-1] + 9)
    keep = np.ones(i1 - i0, bool)
    quiet = db[i0:i1] < -38
    j = 0
    while j < len(quiet):  # shorten long pauses inside a line
        e = j
        while e < len(quiet) and quiet[e]:
            e += 1
        if e - j > 22:
            keep[j + 9:e - 7] = False
        j = max(e, j + 1)
    chunks, f = [], 0
    while f < len(keep):
        e = f
        while e < len(keep) and keep[e] == keep[f]:
            e += 1
        if keep[f]:
            c = take[(i0 + f) * HOP:(i0 + e) * HOP].copy()
            r = min(240, len(c) // 2)
            c[:r] *= np.linspace(0, 1, r); c[-r:] *= np.linspace(1, 0, r)
            chunks.append(c)
        f = e
    seg = np.concatenate(chunks)
    with tempfile.NamedTemporaryFile(suffix=".f32") as tf:
        seg.astype(np.float32).tofile(tf.name)
        seg = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", tf.name,
                                            "-af", f"atempo={TEMPO}", "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32)
    pos += GAP.get(n, .1)
    remap = np.concatenate([[0], np.cumsum(keep)]) / 100 / TEMPO
    at = lambda x: pos + float(remap[int(np.clip(round(x * 100) - i0, 0, len(keep)))])
    lw = [[t, at(h[1]), at(h[2])] for t, h in zip(tk, hw)]
    if n == 0:
        lw[0][1] = pos
    words.append(lw)
    spans.append((pos, pos + len(seg) / SR)); out.append((pos, seg)); pos += len(seg) / SR
total = pos + 1.5
N = int(total * SR)


def W(line, start, nth=0):
    return [w for w in words[line] if w[0].lower().startswith(start.lower())][nth]


c = {
    "kaun": spans[1][0], "main": spans[2][0], "khaali": W(2, "khaali")[1] - .1, "itna": W(2, "Itna")[1],
    "haath1": W(2, "haath")[1] + .03, "haath2": W(2, "haath", 1)[1] + .03, "lift": spans[4][0] + .15, "alive": W(4, "dekh")[1] + .05,
    "c1": W(5, "tap")[1] + .05, "copy": W(5, "copy")[1], "p1": W(5, "Do")[1] + .05, "p2": W(5, "tap", 1)[1] + .08, "paste": W(5, "paste")[1],
    "right": W(5, "Right")[1], "u1": W(5, "tap", 2)[1] + .06, "undo": W(5, "undo")[1], "waah": spans[6][0],
    "m1": W(7, "Do")[1] + .05, "m2": W(7, "tap")[1] + .08, "music": W(7, "gaana")[1],
    "s1": W(7, "Teen")[1] + .02, "s3": W(7, "tap", 1)[1] + .1, "shutter": W(7, "screenshot")[1] + .2,
    "jaadu": spans[8][0], "name": W(9, "MacTap")[1], "free": W(9, "free")[1], "ask": spans[10][0], "m2chip": spans[11][0], "set": W(11, "har")[1],
    "cta": spans[12][0], "typeA": W(12, "Comment")[1], "typeB": W(12, "MacTap")[2], "dm": W(12, "link")[1], "end": spans[12][1],
}
c["s2"] = (c["s1"] + c["s3"]) / 2
c = {k: round(float(v), 3) for k, v in c.items()}

voice = np.zeros(N)
mouth = np.zeros(int(total * FPS) + 2)
for n, (p, seg) in enumerate(out):
    i = int(p * SR); voice[i:i + len(seg)] += seg
    if script["lines"][n]["who"] == "palm":
        for f in range(int(p * FPS), int((p + len(seg) / SR) * FPS) + 1):
            a = max(0, int((f / FPS - p) * SR) - 500); s = seg[a:a + 1700]
            if len(s):
                mouth[f] = max(mouth[f], float(np.sqrt((s ** 2).mean())))
mouth = np.clip(mouth / np.percentile(mouth[mouth > .01], 88), 0, 1) ** .8
voice *= .82 / np.abs(voice).max()

(ROOT / "public/tech/mactap-v2.json").write_text(json.dumps({
    "total": round(total, 3), "cues": c, "mouth": [round(float(x), 2) for x in mouth],
    "lines": [{"who": l["who"], "start": round(a, 3), "end": round(b, 3), "words": [[t, round(x, 3), round(y, 3)] for t, x, y in lw]}
              for l, (a, b), lw in zip(script["lines"], spans, words)]}, ensure_ascii=False))

# ---- music: a cheeky bass-and-clap groove; the song that the taps start is a second, faster one ----
midi = lambda m: 440 * 2 ** ((m - 69) / 12)
tt = np.arange(N) / SR


def groove(bpm, bass, stabs, lead, bright):
    y = np.zeros(N); s16 = 60 / bpm / 4

    def put(at, z, g):
        i = int(at * SR)
        if 0 <= i < N:
            z = z[:N - i]; y[i:i + len(z)] += z * g
    x = np.arange(int(.35 * SR)) / SR
    kick = np.sin(2 * np.pi * (46 * x + 14 * (1 - np.exp(-x * 34)) / 3.4)) * np.exp(-x * 11)
    nz = rng.standard_normal(int(.18 * SR)); xn = np.arange(len(nz)) / SR
    clap = np.convolve(nz, [1, -.6], "same") * (np.exp(-xn * 26) + .6 * np.exp(-np.abs(xn - .014) * 300))
    hat = np.diff(rng.standard_normal(int(.05 * SR) + 1)) * np.exp(-np.arange(int(.05 * SR)) / SR * 100)
    for s in range(int(total / s16) + 1):
        at, b = s * s16, s % 16
        if b in (0, 6, 8, 14): put(at, kick, .85)
        if b in (4, 12): put(at, clap, .26)
        if b % 2 == 0: put(at, hat, .07 if b % 4 else .04)
        m = bass[s % len(bass)]
        if m:
            q = np.arange(int(s16 * 1.7 * SR)) / SR; f = midi(m)
            w = np.sign(np.sin(2 * np.pi * f * q)) * .3 + np.sin(2 * np.pi * f * q)
            w = np.convolve(w, np.ones(30) / 30, "same") * np.minimum(1, q / .004) * np.exp(-q * 6)
            put(at, w, .42)
        ch = stabs[s % len(stabs)]
        for m in ch or ():
            q = np.arange(int(.22 * SR)) / SR; f = midi(m)
            put(at, (np.sin(2 * np.pi * f * q) + bright * np.sin(4 * np.pi * f * q) + .2 * np.sin(6 * np.pi * f * q)) * np.exp(-q * 15), .1)
        m = lead[s % len(lead)]
        if m:
            q = np.arange(int(.2 * SR)) / SR
            put(at, np.sin(2 * np.pi * midi(m) * q + 2.2 * np.sin(4 * np.pi * midi(m) * q) * np.exp(-q * 20)) * np.exp(-q * 13), .11)
    return y / np.abs(y).max()


_ = 0
A = groove(104, [40, _, _, 40, _, _, 43, _, 45, _, _, 45, _, 47, 43, _], [_, _, (64, 67, 71), _] * 4,
           [76, _, _, 79, _, 78, _, _] + [_] * 8 + [71, _, _, 74, _, 76, _, _] + [_] * 8, .4)
B = groove(126, [45, _, 45, 57, _, 45, _, 57, 41, _, 41, 53, 43, _, 43, 55], [_, _, (69, 72, 76), _, _, _, (69, 72, 76), _, _, _, (65, 69, 72), _, _, _, (67, 71, 74), _],
           [81, _, 84, _, 88, _, 84, _, 81, _, 79, _, 76, _, 79, _], .7)
music = np.where(tt < c["music"], A, B)  # the second song starts when "gaana chalu" lands
g = np.full(N, .2)


def level(a, b, v):
    g[(tt >= a) & (tt < b)] = v


level(0, .5, .1); level(c["kaun"] - .05, c["main"] + .9, 0)  # the joke lands in silence
level(c["alive"] - .75, c["alive"], .03)
level(c["alive"], c["waah"] + .5, .3); level(c["waah"] + .5, c["m1"] - .2, .2)
level(c["m1"] - .2, c["music"], 0); level(c["music"], c["s1"] - .1, .5); level(c["s1"] - .1, c["jaadu"], .36)
level(c["jaadu"], c["name"], .2); level(c["name"], c["ask"], .3); level(c["ask"], c["m2chip"], .08); level(c["m2chip"], c["cta"], .2)
level(c["cta"], total, .26); level(c["end"] + .1, total, .42)
r = int(.02 * SR); g = np.convolve(np.pad(g, r, mode="edge"), np.ones(2 * r + 1) / (2 * r + 1), "valid")
g *= np.clip((total - tt) / .5, 0, 1)
env = np.sqrt(np.add.reduceat(voice ** 2, np.arange(0, N, HOP)) / HOP); env = np.convolve(env, np.ones(12) / 12, "same")
music = music * g * np.interp(tt, np.arange(len(env)) / 100, 1 - .5 * np.clip(env / .09, 0, 1))

fx = np.zeros(N)


def sfx(name, at, gain):
    a = load(glob.glob(str(SFX / f"*__{name}*.wav"))[0]); a = a / max(np.abs(a).max(), 1e-6)
    i = max(0, int(at * SR)); a = a[:max(0, N - i)]; fx[i:i + len(a)] += a * gain


def boom(at, gain):
    x = np.arange(int(.9 * SR)) / SR; i = int(at * SR)
    z = np.sin(2 * np.pi * (38 * x + 60 * (1 - np.exp(-x * 14)) / 14)) * np.exp(-x * 4.5)
    z = z[:N - i]; fx[i:i + len(z)] += z * gain


def knock(at, gain, f=210):  # a fingertip on aluminium
    x = np.arange(int(.16 * SR)) / SR; i = int(at * SR)
    z = np.sin(2 * np.pi * f * x) * np.exp(-x * 42) + .5 * np.sin(2 * np.pi * f * 2.76 * x) * np.exp(-x * 60) + .35 * rng.standard_normal(len(x)) * np.exp(-x * 260)
    z = z[:N - i] / np.abs(z).max(); fx[i:i + len(z)] += z * gain


sfx("04_brutalist", .02, .5); sfx("04_clean_whip", c["kaun"] - .1, .5)
for k in ("haath1", "haath2"): sfx("04_brutalist", c[k], .4); knock(c[k], .5, 120)
x = np.arange(int(.7 * SR)) / SR; i = int((c["alive"] - .7) * SR)  # riser into the reveal
fx[i:i + len(x)] += np.convolve(rng.standard_normal(len(x)), np.ones(6) / 6, "same") * (x / .7) ** 3 * .35
knock(c["alive"], .8); boom(c["alive"], .8); sfx("01_warm_glass", c["alive"], .35)
for k in ("c1", "p1", "p2"): knock(c[k], .8)
for k in ("u1", "m1", "m2", "s1", "s2", "s3"): knock(c[k], .8, 260)
sfx("01_soft_wooden", c["copy"], .5); sfx("02_water", c["paste"], .7); sfx("04_clean_whip", c["right"] - .1, .4); sfx("03_code_spotlight", c["undo"] - .03, .4)
boom(c["music"], .5); sfx("04_camera", c["shutter"], .9)
sfx("01_silk", c["jaadu"] - .05, .4); boom(c["name"], .55); sfx("03_double", c["name"], .4); sfx("02_teenage", c["free"], .25)
for k in range(2): sfx("01_soft_wooden", c["m2chip"] + k * .22, .4)
sfx("03_soft_analog", c["m2chip"] + .44, .22)
for q in np.arange(c["set"], c["cta"] - .15, .16): sfx("02_braun", q, .16)
sfx("04_clean_whip", c["cta"] - .1, .45)
for q in np.linspace(c["typeA"] + .1, c["typeB"], 7): sfx("01_ceramic", q, .22)
sfx("01_soft_wooden", c["typeB"] + .08, .5); sfx("04_minimal", c["dm"] + .1, .4)

mix = np.tanh((voice + music + fx) * .95)
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                      "-ar", str(SR), "-ac", "2", "-c:a", "aac", "-b:a", "192k", str(ROOT / "public/tech/mactap-v2.m4a")], stdin=subprocess.PIPE)
p.communicate(mix.astype(np.float32).tobytes())
print("total", round(total, 2)); print(c)
for l, (a, b), lw in zip(script["lines"], spans, words): print(f"{a:6.2f}-{b:6.2f} {l['who']:4s}", " ".join(f"{t}@{x:.2f}" for t, x, y in lw))
