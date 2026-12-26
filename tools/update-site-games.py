#!/usr/bin/env python3
"""Copy the two game tables of the EmuFive README.md into index.html.

Run after the README tables change:
    python3 tools/update-site-games.py path/to/EmuFive/README.md
"""
import html
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
readme = Path(sys.argv[1]).read_text(encoding="utf-8")
page_path = root / "index.html"
page = page_path.read_text(encoding="utf-8")


def rows_after(summary):
    part = readme.split(summary, 1)[1].split("</details>", 1)[0]
    rows = []
    for line in part.splitlines():
        line = line.strip()
        if not line.startswith("|") or line.startswith("|---") or line.startswith("| Game |"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        rows.append(cells)
    return rows


def to_html(rows):
    out = []
    for cells in rows:
        tds = "".join(f"<td>{html.escape(c)}</td>" for c in cells)
        out.append(f"        <tr>{tds}</tr>")
    return "\n".join(out)


for key, summary in (("works", "Games that work"), ("notyet", "Games that don't work yet")):
    rows = rows_after(summary)
    pat = re.compile(rf"(<!-- games-{key}:start -->\n).*?(<!-- games-{key}:end -->)", re.S)
    page = pat.sub(lambda m: m.group(1) + to_html(rows) + "\n" + m.group(2), page)
    print(f"{key}: {len(rows)} games")

page_path.write_text(page, encoding="utf-8")
