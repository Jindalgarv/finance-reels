"""Timeline and sound for the MacTap reel (the MacBook that gets slapped).
Usage: python tools/mactap_mix.py <sound effects folder>
Tightens the pauses in the recorded dialogue, times every word, then mixes voice, music and effects.
Writes public/tech/mactap.json and public/tech/mactap.m4a. Music, violin, slaps and tabla are made here from scratch."""
import glob
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TAKE, SFX = "puck-achird", Path(sys.argv[1])
SR, FPS, TEMPO = 48000, 30, 1.05
rng = np.random.default_rng(3)
script = json.loads((ROOT / "content/tech/mactap.json").read_text())
report = json.loads((ROOT / "content/tech/voice-mactap/report.json").read_text())[TAKE]


def load(path, af="anull"):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-af", af, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


take = load(ROOT / f"content/tech/voice-mactap/{TAKE}.wav")
HOP = SR // 100
db = 20 * np.log10(np.sqrt(np.add.reduceat(take ** 2, np.arange(0, len(take), HOP)) / HOP) + 1e-6)
db = np.convolve(db, np.ones(3) / 3, "same")

# ---- which heard words belong to which line ----
heard = []
for w, a, b in report["words"]:
    if w == "चलना" or w.startswith("M1R"):  # two script words heard as one
        heard += [[w, a, (a + b) / 2], [w, (a + b) / 2, b]]
    elif heard and (heard[-1][0], w) in (("कौन", "सा"), ("तुर", "में")):  # one script word heard as two
        heard[-1][2] = b
    else:
        heard.append([w, a, b])
heard.insert(5 + 1, ["आह!", 3.1, 3.72])  # the wail is not transcribed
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

GAP = {0: .5, 1: .3, 2: .5, 3: .15, 5: .1, 8: .55, 9: .35, 10: .2, 11: .3, 12: .15, 13: .35, 14: .95}  # pause before line n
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
    words.append(lw)
    spans.append((pos, pos + len(seg) / SR)); out.append((pos, seg)); pos += len(seg) / SR
total = pos + 2.3
N = int(total * SR)


def W(line, start, nth=0):
    return [w for w in words[line] if w[0].lower().startswith(start.lower())][nth]


c = {
    "slap1": .1, "slap2": .42, "face": spans[1][0], "halka": W(5, "Halka")[1], "demo": W(5, "Left")[1],
    "tap1": W(5, "tap", 1)[1] + .05, "copy": W(5, "copy")[1], "tap2a": W(5, "Do")[1] + .08, "tap2b": W(5, "tap", 2)[1] + .1, "paste": W(5, "paste")[1],
    "tap3": W(7, "tap")[1] + .05, "undo": W(7, "undo")[1], "tap4a": W(7, "Do")[1] + .05, "tap4b": W(7, "tap", 1)[1] + .08, "music": W(7, "gaana")[1],
    "sad": spans[9][0], "zero": spans[11][0], "name": W(11, "MacTap")[1], "free": W(11, "App")[1], "cards": W(11, "Kaunsa")[1],
    "old": W(12, "purana")[1], "dry": spans[13][0], "tabla": W(13, "tabla")[1], "cta": spans[14][0],
    "typeA": W(14, "Comment")[1], "typeB": W(14, "MacTap")[2], "dm": W(14, "link")[1], "end": spans[14][1], "pat": spans[14][1] + .95,
}
c = {k: round(float(v), 3) for k, v in c.items()}

voice = np.zeros(N)
mouth = np.zeros(int(total * FPS) + 2)
for n, (p, seg) in enumerate(out):
    i = int(p * SR); voice[i:i + len(seg)] += seg
    if script["lines"][n]["who"] == "mac":
        for f in range(int(p * FPS), int((p + len(seg) / SR) * FPS) + 1):
            a = max(0, int((f / FPS - p) * SR) - 500); s = seg[a:a + 1700]
            if len(s):
                mouth[f] = max(mouth[f], float(np.sqrt((s ** 2).mean())))
mouth = np.clip(mouth / np.percentile(mouth[mouth > .01], 88), 0, 1) ** .8
voice *= .82 / np.abs(voice).max()

(ROOT / "public/tech/mactap.json").write_text(json.dumps({
    "total": round(total, 3), "cues": c, "mouth": [round(float(x), 2) for x in mouth],
    "lines": [{"who": l["who"], "start": round(a, 3), "end": round(b, 3), "words": [[t, round(x, 3), round(y, 3)] for t, x, y in lw]}
              for l, (a, b), lw in zip(script["lines"], spans, words)]}, ensure_ascii=False))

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
A = groove(100, [36, _, _, 36, _, _, 39, _, 41, _, _, 41, _, 43, 39, _], [_, _, (60, 63, 67), _] * 4,
           [72, _, 75, _, 79, _, 78, _] + [_] * 8 + [77, _, 75, _, 72, _, 70, _] + [_] * 8, .4)
Bq = groove(126, [45, _, 57, _, 45, _, 57, _, 41, _, 53, _, 43, _, 55, _], [_, _, (69, 72, 76), _, _, _, (69, 72, 76), _, _, _, (65, 69, 72), _, _, _, (67, 71, 74), _],
            [81, _, 84, 86, 88, _, 86, 84, 81, _, 79, 81, 76, _, 79, _], .7)
B = np.zeros(N); i = int(c["music"] * SR); B[i:] = Bq[:N - i]  # the disco starts on its own downbeat


def violin(at, notes, gain):  # a slow, weepy line with vibrato
    y, ph, p0 = np.zeros(N), 0.0, None
    for m, d in notes:
        x = np.arange(int(d * SR)) / SR
        f = midi(m) * np.ones(len(x))
        if p0: f = np.exp(np.interp(x, [0, .12], np.log([midi(p0), midi(m)])))
        f = f * 2 ** (.35 / 12 * np.sin(2 * np.pi * 5.8 * x) * np.clip(x / .3, 0, 1))
        a = ph + 2 * np.pi * np.cumsum(f) / SR; ph = a[-1]
        z = sum(np.sin(k * a) / k ** 1.25 for k in range(1, 9)) * (np.clip(x / .09, 0, 1) * np.clip((d - x) / .05, .55, 1))
        i = int(at * SR); z = z[:max(0, N - i)]; y[i:i + len(z)] += z; at += d; p0 = m
    return y * gain / max(np.abs(y).max(), 1e-6)


sadlen = c["zero"] - c["sad"] + .25
V = violin(c["sad"] - .25, [(76, sadlen * .2), (75, sadlen * .13), (76, sadlen * .12), (72, sadlen * .2), (69, sadlen * .2), (68, sadlen * .15)], .2)
ring = lambda y, n, g: y + g * np.pad(y, (int(n * SR), 0))[:N]
V = ring(ring(V, .061, .4), .137, .3)
music = np.where((tt >= c["music"]) & (tt < c["sad"]), B, A)
g = np.full(N, .2)


def level(a, b, v):
    g[(tt >= a) & (tt < b)] = v


level(0, c["face"], 0)  # slaps and shouting first
level(c["face"], spans[3][0], 0)  # confusion in silence
level(spans[3][0], spans[4][1], .16); level(spans[5][0], c["halka"], .24); level(c["halka"], c["demo"], .1)
level(c["music"] - .3, c["music"], 0); level(c["music"], c["sad"] - .3, .46); level(c["sad"] - .3, c["zero"], 0)
level(c["zero"], c["old"] - .1, .27); level(c["old"] - .1, c["cta"], 0); level(c["cta"], total, .26)
level(c["end"] + .15, c["pat"], 0); level(c["pat"], total, .42)
r = int(.015 * SR); g = np.convolve(np.pad(g, r, mode="edge"), np.ones(2 * r + 1) / (2 * r + 1), "valid")
g *= np.clip((total - tt) / .3, 0, 1)
env = np.sqrt(np.add.reduceat(voice ** 2, np.arange(0, N, HOP)) / HOP); env = np.convolve(env, np.ones(12) / 12, "same")
music = (music * g + V) * np.interp(tt, np.arange(len(env)) / 100, 1 - .5 * np.clip(env / .09, 0, 1))

fx = np.zeros(N)


def put(at, z, gain):
    i = max(0, int(at * SR)); z = z[:max(0, N - i)]; fx[i:i + len(z)] += z * gain


def sfx(name, at, gain):
    a = load(glob.glob(str(SFX / f"*__{name}*.wav"))[0]); put(at, a / max(np.abs(a).max(), 1e-6), gain)


def boom(at, gain):
    x = np.arange(int(.9 * SR)) / SR
    put(at, np.sin(2 * np.pi * (38 * x + 60 * (1 - np.exp(-x * 14)) / 14)) * np.exp(-x * 4.5), gain)


def slap(at, gain):
    x = np.arange(int(.3 * SR)) / SR; n = rng.standard_normal(len(x))
    crack = np.diff(n, prepend=0) * np.exp(-x * 75) * .5 + np.convolve(n, np.ones(8) / 8, "same") * np.exp(-x * 34) * 1.3
    z = crack + 1.1 * np.sin(2 * np.pi * (85 * x + 5 * (1 - np.exp(-x * 40)))) * np.exp(-x * 17)
    put(at, z / np.abs(z).max(), gain)


def knock(at, gain, f=210):  # a fingertip on aluminium
    x = np.arange(int(.16 * SR)) / SR
    z = np.sin(2 * np.pi * f * x) * np.exp(-x * 42) + .5 * np.sin(2 * np.pi * f * 2.76 * x) * np.exp(-x * 60) + .35 * rng.standard_normal(len(x)) * np.exp(-x * 260)
    put(at, z / np.abs(z).max(), gain)


def tabla(at, kind, gain):
    x = np.arange(int(.45 * SR)) / SR
    hi = sum(a * np.sin(2 * np.pi * 330 * k * x) * np.exp(-x * d) for k, a, d in ((1, .7, 13), (2, .8, 15), (3, .35, 22), (4, .15, 30)))
    lo = np.sin(2 * np.pi * np.cumsum(88 + 46 * np.clip(x / .16, 0, 1)) / SR) * np.exp(-x * 8) * 1.3
    z = {"na": hi, "ge": lo, "dha": hi + lo, "ti": hi * np.exp(-x * 45) * 1.4}[kind] + .2 * rng.standard_normal(len(x)) * np.exp(-x * 300)
    put(at, z / np.abs(z).max(), gain)


slap(c["slap1"], .8); slap(c["slap2"], 1.0); boom(c["slap2"], .5); sfx("01_soft_wooden", c["slap2"] + .12, .45)
for k, x in enumerate((0, .38, .76)): boom(c["face"] + x, .55 + .1 * k); sfx("04_clean_whip", c["face"] + x - .05, .35)  # triple zoom
sfx("03_double", words[2][2][1], .3); sfx("01_silk", spans[3][0] - .05, .35); sfx("01_silk", spans[4][0] + .45, .35)
sfx("04_clean_whip", c["halka"] - .1, .4)
for k in ("tap1", "tap2a", "tap2b"): knock(c[k], .75)
for k in ("tap3", "tap4a", "tap4b"): knock(c[k], .75, 260)
sfx("04_camera", c["copy"] - .02, .4); sfx("02_water", c["paste"], .55); sfx("03_code_spotlight", c["undo"] - .05, .4)
boom(c["music"], .8); sfx("01_silk", c["sad"] - .3, .3)
sfx("01_warm_glass", c["zero"], .4); boom(c["name"], .7); sfx("02_teenage", c["name"] + .1, .25)
for q in np.arange(c["cards"], c["old"] - .15, .15): sfx("02_braun", q, .16)
sfx("02_warm_paper", c["old"] - .1, .5)
for k, x in enumerate(np.arange(c["tabla"], c["cta"] - .16, .13)):
    late = x > spans[13][1]
    tabla(x, ("dha", "ti", "na", "ti", "ge", "na", "dha", "na")[k % 8], .75 if late else .3)
sfx("04_clean_whip", c["cta"] - .1, .45)
for q in np.linspace(c["typeA"] + .1, c["typeB"], 7): sfx("01_ceramic", q, .22)
sfx("01_soft_wooden", c["typeB"] + .08, .5); sfx("04_minimal", c["dm"] + .1, .4)
sfx("01_silk", c["end"] + .15, .5)
for q in (0, .29, .57): knock(c["pat"] + q, .4, 150)
sfx("04_minimal", c["pat"] + .05, .25)

mix = np.tanh((voice + music + fx) * .95)
p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                      "-ar", str(SR), "-ac", "2", "-c:a", "aac", "-b:a", "192k", str(ROOT / "public/tech/mactap.m4a")], stdin=subprocess.PIPE)
p.communicate(mix.astype(np.float32).tobytes())
print("total", round(total, 2)); print(c)
for l, (a, b), lw in zip(script["lines"], spans, words): print(f"{a:6.2f}-{b:6.2f} {l['who']:4s}", " ".join(f"{t}@{x:.2f}" for t, x, y in lw))
