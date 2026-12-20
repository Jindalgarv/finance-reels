"""Story channel: render the next episode of the active story and post it.

Episodes live in content/stories/<story>/epNN.json, cast in content/stories/<story>/cast.json,
the active story in content/stories/active.json. Posted episodes are logged in
analytics/story-posts.json. Episodes post strictly in order; a failed episode is retried next slot.

Usage: python pipeline/story_slot.py [--dry-run] [--episode N] [--min-gap-hours H]
"""
import argparse
import datetime as dt
import os
import shutil
import subprocess
import sys
import traceback
from pathlib import Path

from common import ANALYTICS, CONTENT, OUT, PUBLIC, ROOT, load_config, media_duration, read_json, write_json
from story_voice import voice_episode
from tts_engines import estimate_words

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
STORIES = CONTENT / "stories"
LOG = ANALYTICS / "story-posts.json"
GAP = 0.35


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
    wavs, engine = voice_episode(ep, cast, work / "voice", log)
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
        if os.environ.get("CF_ACCOUNT_ID"):
            jpg = work / f"s{si}.jpg"
            try:
                image_cloudflare(fill(prompt, cast) + ". " + style, jpg, {**cfg, "image_style": style})
                visual = {"type": "image", "src": str(rel / jpg.name)}
            except Exception as e:
                log.append(f"image {si} failed: {e}")
        onscreen = None
        if si == 0:
            onscreen = f"Episode {n}: {ep['title']}"
        elif si == len(groups) - 1:
            onscreen = f"Episode {n + 1} jaldi aa raha hai"
        scenes.append({"audio": str(rel / mp3.name), "durationSec": round(media_duration(mp3), 3),
                       "words": words, "onscreen": onscreen, "visual": visual, "fx": fx})
    props = {"id": rid, "title": ep["title"], "handle": cfg["handle"],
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
    a = ap.parse_args()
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
    print(f"posted {rec}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
