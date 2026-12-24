"""Voice a tech reel script, one file per scene, then transcribe each file as a check.
Usage: python tools/tech_voice.py content/tech/holdpad.json <out dir>   (needs SARVAM_API_KEY)"""
import json
import os
import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from tts_engines import sarvam_tts  # noqa: E402

script = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
cfg = json.loads((Path(__file__).resolve().parent.parent / "pipeline" / "config.json").read_text())
report = {}
for i, s in enumerate(script["scenes"]):
    wav = out / f"{i:02d}-{s['key']}.wav"
    sarvam_tts(s["voiceover_deva"], wav, cfg)
    with wav.open("rb") as f:
        r = requests.post("https://api.sarvam.ai/speech-to-text",
                          headers={"api-subscription-key": os.environ["SARVAM_API_KEY"]},
                          files={"file": (wav.name, f, "audio/wav")},
                          data={"model": "saarika:v2.5", "language_code": "hi-IN", "with_timestamps": "true"}, timeout=120)
    report[wav.name] = r.json() if r.ok else f"{r.status_code} {r.text[:200]}"
(out / "transcripts.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
