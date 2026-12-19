"""Refresh the 60-day Instagram token and print it for the workflow to store as a secret."""
import os
import sys

from instagram import refresh_token

tok, exp = refresh_token()
# mask in logs, hand to the next step via GITHUB_OUTPUT-safe file
print(f"::add-mask::{tok}")
with open(os.environ.get("TOKEN_OUT", "new_token.txt"), "w") as f:
    f.write(tok)
print(f"refreshed; expires in {exp // 86400} days", file=sys.stderr)
