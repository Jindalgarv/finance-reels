"""Copy stdin to stdout with secret values replaced by ***. Run logs are committed to a public
repo, and a network error can print a request URL that contains the Instagram token."""
import os
import sys
from urllib.parse import quote

NAMES = ["IG_ACCESS_TOKEN", "CF_API_TOKEN", "CF_ACCOUNT_ID", "GEMINI_API_KEY", "SARVAM_API_KEY", "GITHUB_TOKEN"]
secrets = {v for n in NAMES if len(v := os.environ.get(n, "").strip()) >= 8}
secrets |= {quote(s, safe="") for s in secrets}
for line in sys.stdin:
    for s in sorted(secrets, key=len, reverse=True):
        line = line.replace(s, "***")
    sys.stdout.write(line)
    sys.stdout.flush()
