# emufive.github.io

The website of [EmuFive](https://github.com/blue0x1/EmuFive), a PS5 emulator for the PS4. Plain HTML and CSS, served by GitHub Pages from `main`.

The version, the changelog and the game list load from GitHub when the page opens (the releases API and the README). The HTML keeps a copy of the game tables for when GitHub is not reached; refresh it with:

```bash
python3 tools/update-site-games.py ../EmuFive/README.md
```
