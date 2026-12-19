"""Validate a reel script JSON before it enters the queue or gets posted.

Usage: python pipeline/validate.py content/queue/*.json
Exit code 1 if any file fails.
"""
import re
import sys
from pathlib import Path

from common import read_json

VISUAL_TYPES = {"title", "image", "chart"}
BANNED = [
    # no specific buy/sell calls or guarantees
    r"\bguaranteed returns?\b",
    r"\bsure[- ]shot\b",
    r"\bbuy (this|these) (stock|share|fund)s?\b",
    r"\bmultibagger\b",
]


def validate(data: dict) -> list[str]:
    errs: list[str] = []
    for key in ["id", "topic", "category", "hook_style", "title", "scenes", "caption", "hashtags", "facts"]:
        if key not in data:
            errs.append(f"missing field: {key}")
    if errs:
        return errs

    scenes = data["scenes"]
    if not (4 <= len(scenes) <= 10):
        errs.append(f"scenes: need 4-10, got {len(scenes)}")
    words = 0
    for i, s in enumerate(scenes):
        vo = (s.get("voiceover") or "").strip()
        if data.get("language") == "hinglish" and not (s.get("voiceover_deva") or "").strip():
            errs.append(f"scene {i}: hinglish script needs voiceover_deva")
        if not vo:
            errs.append(f"scene {i}: empty voiceover")
        words += len(vo.split())
        v = s.get("visual") or {}
        t = v.get("type")
        if t not in VISUAL_TYPES:
            errs.append(f"scene {i}: visual.type must be one of {sorted(VISUAL_TYPES)}")
        elif t == "image" and not v.get("prompt"):
            errs.append(f"scene {i}: image visual needs a prompt")
        elif t == "title" and not v.get("text"):
            errs.append(f"scene {i}: title visual needs text")
        elif t == "chart":
            c = v.get("chart") or {}
            if c.get("kind") not in {"bar", "line"}:
                errs.append(f"scene {i}: chart.kind must be bar or line")
            labels, values = c.get("labels") or [], c.get("values") or []
            if not labels or len(labels) != len(values):
                errs.append(f"scene {i}: chart labels and values must be same non-zero length")
            if not all(isinstance(x, (int, float)) for x in values):
                errs.append(f"scene {i}: chart values must be numbers")
            if not c.get("title"):
                errs.append(f"scene {i}: chart needs a title")
        if s.get("onscreen") and len(s["onscreen"]) > 40:
            errs.append(f"scene {i}: onscreen text over 40 chars")
    if not (90 <= words <= 175):
        errs.append(f"voiceover words: need 90-175 (about 40-60 s), got {words}")
    if scenes and scenes[0].get("visual", {}).get("type") != "title":
        errs.append("scene 0 must be a title card (the hook)")

    facts = data["facts"]
    if not facts:
        errs.append("facts: at least one checked fact with a source is required")
    for i, f in enumerate(facts):
        if not f.get("claim") or not str(f.get("source", "")).startswith("http"):
            errs.append(f"fact {i}: needs claim and an http(s) source")
        if not f.get("checked_on"):
            errs.append(f"fact {i}: needs checked_on date")

    if len(data["caption"]) > 2000:
        errs.append("caption over 2000 chars")
    if len(data["hashtags"]) > 8:
        errs.append("max 8 hashtags")

    text = " ".join([s.get("voiceover", "") for s in scenes] + [data["caption"]]).lower()
    for pat in BANNED:
        if re.search(pat, text):
            errs.append(f"banned phrase matched: {pat}")
    return errs


def main(paths: list[str]) -> int:
    bad = 0
    for p in paths:
        errs = validate(read_json(Path(p)))
        if errs:
            bad += 1
            print(f"FAIL {p}")
            for e in errs:
                print(f"  - {e}")
        else:
            print(f"OK   {p}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
