#!/usr/bin/env python3
"""Build one fixed page per language from index.html (English) and i18n/<lang>.json.

Writes <lang>/index.html (ar/, zh-CN/, fr/ ...) with the text, title, description, share tags,
canonical address and hreflang links already in that language, so search engines and link
previews (WhatsApp, X, Discord) see the translation without running any script.
Run it again after changing index.html or a translation:  python3 tools/build-langs.py
"""
import hashlib, html, json, os, re
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://emufive.github.io/'
LANGS = ['ar', 'zh-CN', 'fr', 'es', 'de', 'it', 'pt-BR', 'tr']
LOCALE = {'ar': 'ar_AR', 'zh-CN': 'zh_CN', 'fr': 'fr_FR', 'es': 'es_ES', 'de': 'de_DE', 'it': 'it_IT', 'pt-BR': 'pt_BR', 'tr': 'tr_TR'}
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}


class Spans(HTMLParser):
    """Finds every element with data-i18n: where its inner HTML starts and ends."""
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src, self.stack, self.found = src, [], []
        self.lines = [0]
        for line in src.splitlines(keepends=True):
            self.lines.append(self.lines[-1] + len(line))

    def at(self):
        l, c = self.getpos()
        return self.lines[l - 1] + c

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            return
        start = self.at()
        self.stack.append((tag, dict(attrs), start, start + len(self.get_starttag_text())))

    def handle_endtag(self, tag):
        while self.stack:
            t, attrs, start, inner = self.stack.pop()
            if t == tag:
                if 'data-i18n' in attrs:
                    self.found.append((attrs['data-i18n'], start, inner, self.at()))
                return


def rebuild(inner, s):
    """A translation writes bare tags (<a>, <code>, <span>); each takes the full opening tag,
    with its attributes, from the English HTML, in order (the same rule as i18n.js)."""
    queue = {}
    for m in re.finditer(r'<([a-z0-9]+)\b[^>]*>', inner, re.I):
        queue.setdefault(m.group(1).lower(), []).append(m.group(0))
    return re.sub(r'<([a-z0-9]+)>', lambda m: queue.get(m.group(1).lower(), [m.group(0)]).pop(0)
                  if queue.get(m.group(1).lower()) else m.group(0), s, flags=re.I)


def text(inner, s):
    s = html.escape(s, quote=False)
    if '<svg' not in inner:
        return s
    # keep the arrow icons: only the words before them change
    return re.sub(r'^(\s*)[^<]*?(\s*)(?=<)', lambda m: m.group(1) + s + m.group(2), inner, count=1)


def build(src, lang, d):
    p = Spans(src)
    p.feed(src)
    out, last = [], 0
    spans = sorted(p.found, key=lambda x: x[1])
    taken = []
    for key, start, inner, end in spans:
        if any(a < start and end <= b for a, b in taken):   # inside a translated parent
            continue
        taken.append((start, end))
    for key, start, inner, end in sorted(p.found, key=lambda x: x[2]):
        if (start, end) not in taken or key not in d:
            continue
        old = src[inner:end]
        new = rebuild(old, d[key]) if '<' in d[key] else text(old, d[key])
        out.append(src[last:inner]); out.append(new); last = end
    out.append(src[last:])
    h = ''.join(out)

    def attr(name, key_attr):
        def f(m):
            tag = m.group(0)
            k = re.search(key_attr + r'="([^"]+)"', tag).group(1)
            if k not in d:
                return tag
            v = html.escape(d[k], quote=True)
            return re.sub(name + r'="[^"]*"', f'{name}="{v}"', tag) if f'{name}="' in tag else tag
        return f
    h = re.sub(r'<[^>]*data-i18n-placeholder="[^"]+"[^>]*>', attr('placeholder', 'data-i18n-placeholder'), h)
    h = re.sub(r'<[^>]*data-i18n-aria="[^"]+"[^>]*>', attr('aria-label', 'data-i18n-aria'), h)

    # head: language, direction, title, description, share tags, own address
    here = f'{SITE}{lang}/'
    e = lambda s: html.escape(s, quote=True)
    h = re.sub(r'<html lang="en"', f'<html lang="{lang}" dir="{"rtl" if lang == "ar" else "ltr"}" data-page-lang="{lang}"', h, count=1)
    h = h.replace(' data-home', '', 1)
    h = re.sub(r'<title>[^<]*</title>', f'<title>{html.escape(d["_title"])}</title>', h, count=1)
    for sel, val in [('name="description"', d['_desc']), ('property="og:title"', d['_title']), ('property="og:description"', d['_desc']),
                     ('property="og:url"', here), ('property="og:locale"', LOCALE[lang]), ('name="twitter:title"', d['_title']),
                     ('name="twitter:description"', d['_desc'])]:
        h = re.sub(r'(<meta %s content=")[^"]*(")' % re.escape(sel), lambda m: m.group(1) + e(val) + m.group(2), h, count=1)
    # structured data for search engines: its description and language
    h = re.sub(r'("description": ")[^"]*(")', lambda m: m.group(1) + d['_desc'].replace('"', '\\"') + m.group(2), h, count=1)
    h = h.replace('"@type": "SoftwareApplication",', f'"@type": "SoftwareApplication",\n  "inLanguage": "{lang}",', 1)
    h = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + here + m.group(2), h, count=1)

    # files are one folder up: every relative src and href starts at the site root
    h = re.sub(r'\b(src|href)="(?!https?:|#|/|mailto:|bitcoin:|data:|\?)([^"]+)"', r'\1="/\2"', h)
    return h


STAMPED = ['i18n.js', 'site.js', 'assets/diagrams/mount.js']


def digest(name):
    return hashlib.sha256(open(os.path.join(ROOT, name), 'rb').read()).hexdigest()[:8]


def stamp():
    """Every style link, and each script in STAMPED, gets ?v=<its content>, so a browser never runs an
    old saved file with a new page. mount.js names diagram.js itself, so that name is stamped first.
    The other scripts are also imported by name from scripts, and a stamp would load them twice."""
    mount = os.path.join(ROOT, 'assets/diagrams/mount.js')
    old = open(mount, encoding='utf-8').read()
    new = re.sub(r"(from '\./diagram\.js)(\?v=\w+)?'", lambda m: f"{m.group(1)}?v={digest('assets/diagrams/diagram.js')}'", old)
    if new != old:
        open(mount, 'w', encoding='utf-8').write(new)
    page = os.path.join(ROOT, 'index.html')
    src = open(page, encoding='utf-8').read()
    out = re.sub(r'(<(?:script|link)\b[^>]*\b(?:src|href)=")((?!https?:|/)[^"?]+\.css|' + '|'.join(map(re.escape, STAMPED)) + r')(?:\?v=\w+)?"',
                 lambda m: f'{m.group(1)}{m.group(2)}?v={digest(m.group(2))}"', src)
    if out != src:
        open(page, 'w', encoding='utf-8').write(out)
    return out


def main():
    src = stamp()
    for lang in LANGS:
        d = json.load(open(os.path.join(ROOT, 'i18n', f'{lang}.json'), encoding='utf-8'))
        os.makedirs(os.path.join(ROOT, lang), exist_ok=True)
        page = build(src, lang, d)
        open(os.path.join(ROOT, lang, 'index.html'), 'w', encoding='utf-8').write(page)
        left = [k for k in re.findall(r'data-i18n="([^"]+)"', src) if k in d and k.startswith('t')]
        print(f'{lang}/index.html  {len(page) // 1024} KB')


if __name__ == '__main__':
    main()
