"""Story channel: render the next episode of the active story and post it.

Episodes live in content/stories/<story>/epNN.json, cast in content/stories/<story>/cast.json,
the active story in content/stories/active.json. Posted episodes are logged in
analytics/story-posts.json. Episodes post strictly in order; a failed episode is retried next slot.

Usage: python pipeline/story_slot.py [--dry-run] [--episode N] [--min-gap-hours H]
"""
import argparse
import datetime as dt
import hashlib
import os
import shutil
import subprocess
import sys
import traceback
from pathlib import Path

from common import ANALYTICS, CONTENT, OUT, PUBLIC, ROOT, load_config, media_duration, read_json, write_json
from slot_guard import IST, skip_reason
from story_voice import voice_episode
from tts_engines import estimate_words

STORIES = CONTENT / "stories"
LOG = ANALYTICS / "story-posts.json"
GAP = 0.35
CACHE = Path(os.environ.get("STORY_CACHE", "/tmp/story-cache"))


def key(*parts) -> str:
    return hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:12]


def posted() -> list[dict]:
    return read_json(LOG) if LOG.exists() else []


def concat(parts: list[Path], dst: Path):
    lst = dst.with_suffix(".txt")
    gap = dst.parent / "gap.wav"
    if not gap.exists():
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono",
                        "-t", str(GAP), str(gap)], check=True)
    seq = []
    for p in parts:
        seq += [p, gap]
    lst.write_text("".join(f"file '{p.resolve()}'\n" for p in seq))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
                    "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000", "-b:a", "192k", str(dst)], check=True)


def json_dump(x) -> str:
    import json
    return json.dumps(x, sort_keys=True, ensure_ascii=False)


def fill(prompt: str, cast: dict) -> str:
    for who, c in cast.items():
        prompt = prompt.replace("{" + who + "}", c.get("look", who))
    return prompt


def build(story: str, n: int, log: list) -> tuple[Path, dict]:
    from produce import image_cloudflare
    cfg = load_config()
    sdir = STORIES / story
    ep = read_json(sdir / f"ep{n:02d}.json")
    cast = read_json(sdir / "cast.json")
    meta = read_json(sdir / "story.json")
    rid = f"{story}-ep{n:02d}"
    rel = Path("build") / rid
    work = PUBLIC / rel
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    # reuse voice and images from earlier runs (dry run then real post) so free quotas are not spent twice
    vkey = key(json_dump(ep["lines"]), json_dump({w: c.get("gemini") for w, c in cast.items()}))
    vdir = CACHE / rid / f"voice-{vkey}"
    if vdir.exists() and len(list(vdir.glob("line*.wav"))) == len(ep["lines"]):
        wavs = [vdir / f"line{i:02d}.wav" for i in range(len(ep["lines"]))]
        engine = (vdir / "engine.txt").read_text().strip() if (vdir / "engine.txt").exists() else "cached"
        log.append(f"voice from cache ({engine})")
    else:
        wavs, engine = voice_episode(ep, cast, work / "voice", log)
        if engine == "gemini" or os.environ.get("STORY_TTS") == "sarvam":
            vdir.mkdir(parents=True, exist_ok=True)
            for i, w in enumerate(wavs):
                shutil.copy(w, vdir / f"line{i:02d}.wav")
            (vdir / "engine.txt").write_text(engine)
            wavs = [vdir / f"line{i:02d}.wav" for i in range(len(wavs))]
    log.append(f"voice engine: {engine}")

    # group lines into scenes: a line with "image" starts a new scene
    groups: list[tuple[str, list[int], list[str]]] = []
    for i, l in enumerate(ep["lines"]):
        if l.get("image") or not groups:
            groups.append((l.get("image") or ep["lines"][0].get("image", ""), [], l.get("fx", [])))
        groups[-1][1].append(i)

    style = cfg.get("story_image_style", "")
    scenes = []
    for si, (prompt, idx, fx) in enumerate(groups):
        mp3 = work / f"s{si}.mp3"
        concat([wavs[i] for i in idx], mp3)
        words, t = [], 0.0
        for i in idx:
            d = media_duration(wavs[i])
            for w in estimate_words(wavs[i], ep["lines"][i]["text"]):
                words.append({**w, "start": w["start"] + t, "end": w["end"] + t})
            t += d + GAP
        visual = {"type": "gradient"}
        jpg = work / f"s{si}.jpg"
        cached = CACHE / rid / f"img-{key(fill(prompt, cast), style)}.jpg"
        if cached.exists():
            shutil.copy(cached, jpg)
            visual = {"type": "image", "src": str(rel / jpg.name)}
        elif os.environ.get("CF_ACCOUNT_ID"):
            try:
                image_cloudflare(fill(prompt, cast) + ". " + style, jpg, {**cfg, "image_style": style})
                visual = {"type": "image", "src": str(rel / jpg.name)}
                cached.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(jpg, cached)
            except Exception as e:
                log.append(f"image {si} failed: {str(e)[:160]}")
                # The image filter sometimes refuses a harmless prompt. Repeat the previous scene's
                # picture (not cached) so one refused prompt cannot stop the whole series.
                prev = work / f"s{si - 1}.jpg"
                if "NSFW" in str(e) and prev.exists():
                    shutil.copy(prev, jpg)
                    visual = {"type": "image", "src": str(rel / jpg.name)}
                    log.append(f"image {si}: reused the previous scene's image")
        if visual["type"] != "image":
            raise RuntimeError(f"image for scene {si} missing; not posting an episode with blank scenes")
        onscreen = None
        if si == 0:
            onscreen = f"Episode {n}: {ep['title']}"
        elif si == len(groups) - 1:
            onscreen = f"Episode {n + 1} jaldi aa raha hai"
        scenes.append({"audio": str(rel / mp3.name), "durationSec": round(media_duration(mp3), 3),
                       "words": words, "onscreen": onscreen, "visual": visual, "fx": fx})
    props = {"id": rid, "title": ep["title"], "handle": cfg.get("story_handle") or cfg["handle"],
             "disclaimer": f"{meta['title']} · Episode {n} · AI fictional story",
             "music": "music/story.mp3" if (PUBLIC / "music" / "story.mp3").exists() else None,
             "scenes": scenes, "mode": "story"}
    write_json(work / "props.json", props)
    out = OUT / f"{rid}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["npx", "remotion", "render", "remotion/index.ts", "Reel", str(out), f"--props={work / 'props.json'}",
           "--log=error", "--codec=h264", "--crf=20", "--audio-bitrate=192k"]
    subprocess.run(cmd, cwd=ROOT, check=True)
    return out, {"ep": ep, "meta": meta, "engine": engine}


def caption(story_meta: dict, ep: dict, n: int) -> str:
    tags = " ".join(story_meta.get("hashtags", []))
    hook = ep.get("caption") or story_meta.get("caption", "")
    return (f"{story_meta['title']} | Episode {n}: {ep['title']}\n\n{hook}\n\n"
            f"Pehle ke saare episodes profile pe hain. Follow karo taaki agla episode miss na ho.\n\n"
            f"AI-generated fictional story. Voices and visuals made with AI. Any resemblance to real people is coincidental.\n\n"
            f"{tags}")[:2150]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--episode", type=int)
    ap.add_argument("--min-gap-hours", type=float, default=0)
    ap.add_argument("--scheduled", action="store_true",
                    help="timer run: post only inside a slot window (IST 9:00-11:30, 15:00-17:30, 21:00-23:59)")
    a = ap.parse_args()
    if a.scheduled and not a.dry_run:
        reason = skip_reason("story")
        if reason:
            print(f"skipping: {reason}")
            return 0
    if not a.dry_run and not load_config().get("story_live"):
        print("story posting is switched off (config story_live=false)")
        return 0
    active = read_json(STORIES / "active.json")
    story = active["story"]
    done = [p for p in posted() if p["story"] == story]
    if a.min_gap_hours and not a.dry_run and posted():
        age = (dt.datetime.now(IST) - dt.datetime.fromisoformat(posted()[-1]["posted_at_ist"])).total_seconds() / 3600
        if age < a.min_gap_hours:
            print(f"last story post {age:.1f} h ago; slot already done")
            return 0
    n = a.episode or (max((p["episode"] for p in done), default=0) + 1)
    if not (STORIES / story / f"ep{n:02d}.json").exists():
        print(f"::error::{story} episode {n} is not written yet")
        return 1
    log: list[str] = []
    try:
        mp4, info = build(story, n, log)
    except Exception:
        print("\n".join(log))
        print("::error::render failed: " + traceback.format_exc()[-1500:])
        return 1
    print("\n".join(log))
    d = media_duration(mp4)
    if not (30 <= d <= 150) or mp4.stat().st_size < 200_000:
        print(f"::error::episode {n} failed the gate: {d:.1f}s, {mp4.stat().st_size} bytes")
        return 1
    cap = caption(info["meta"], info["ep"], n)
    if a.dry_run:
        print(f"dry run OK: {mp4} ({d:.1f}s)\ncaption:\n{cap}")
        return 0
    from instagram import publish_reel
    from run_slot import host_publicly
    os.environ.setdefault("MEDIA_BRANCH", "media-story")
    result = publish_reel(mp4, cap, video_url=host_publicly(mp4))
    rec = {"story": story, "episode": n, "title": info["ep"]["title"], "voice": info["engine"],
           "duration": round(d, 1), "posted_at_ist": dt.datetime.now(IST).isoformat(timespec="minutes"), **result}
    write_json(LOG, posted() + [rec])
    for d in CACHE.glob(f"{story}-ep*"):  # keep the cache small: drop episodes already posted
        try:
            if int(d.name.rsplit("ep", 1)[1]) <= n:
                shutil.rmtree(d)
        except ValueError:
            pass
    print(f"posted {rec}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
