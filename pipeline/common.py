"""Shared helpers for the reels pipeline."""
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
QUEUE = CONTENT / "queue"
BACKUP = CONTENT / "backup"
POSTED = CONTENT / "posted"
HELD = CONTENT / "held"
ANALYTICS = ROOT / "analytics"
PUBLIC = ROOT / "public"
OUT = ROOT / "out"


def load_config() -> dict:
    cfg = json.loads((ROOT / "pipeline" / "config.json").read_text())
    if os.environ.get("IG_HANDLE"):
        cfg["handle"] = os.environ["IG_HANDLE"]
    return cfg


def read_json(p: Path):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def write_json(p: Path, data) -> None:
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def media_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    return float(out)
