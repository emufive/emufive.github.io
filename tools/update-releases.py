#!/usr/bin/env python3
"""Write releases.json: every public EmuFive release, for the changelog when GitHub's API limit is
reached (site.js). Run it after each release:  python3 tools/update-releases.py
Reads GitHub's releases API, or a file with its answer:  python3 tools/update-releases.py answer.json
"""
import json
import sys
import urllib.request
from pathlib import Path

URL = "https://api.github.com/repos/blue0x1/EmuFive/releases?per_page=100"
if len(sys.argv) > 1:
    answer = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
else:
    with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "curl"}), timeout=20) as r:
        answer = json.load(r)
out = [{"tag": x["tag_name"].removeprefix("v"), "name": x["name"], "date": x["published_at"], "body": x["body"] or "", "url": x["html_url"]}
       for x in answer if not x["draft"] and not x["prerelease"]]
assert out, "no releases in the answer"
path = Path(__file__).resolve().parent.parent / "releases.json"
path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{path.name}: {len(out)} releases, newest {out[0]['tag']}")
