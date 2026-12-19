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
    elif os.environ.get("IG_ACCESS_TOKEN") and os.environ.get("IG_USER_ID"):
        # use the account's real username so a handle change needs no code edit
        try:
            import requests
            r = requests.get(
                f"{os.environ.get('IG_GRAPH_HOST') or cfg['graph_host']}/{os.environ['IG_USER_ID']}",
                params={"fields": "username", "access_token": os.environ["IG_ACCESS_TOKEN"]},
                timeout=20,
            )
            if r.ok and r.json().get("username"):
                cfg["handle"] = "@" + r.json()["username"]
        except Exception:
            pass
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
