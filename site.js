// EmuFive site: the version, the changelog and the game list come from GitHub when the page loads.
// The HTML holds a copy of each, so the page reads right without script or when GitHub is not reached.
const REPO = 'blue0x1/EmuFive';
const TTL = 60 * 60 * 1000; // keep GitHub answers for an hour (the API allows 60 calls an hour)

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const I = window.I18N || { lang: 'en', ready: Promise.resolve(), t: (k, e, v) => v ? e.replace(/\{(\w+)\}/g, (m, x) => x in v ? v[x] : m) : e };
const T = I.t;
const day = (d, month = 'long') => new Date(d).toLocaleDateString(I.lang === 'en' ? 'en-GB' : I.lang, { day: 'numeric', month, year: 'numeric' });

/* ---------- the GitHub star count in the header, kept for an hour like the rest */
async function stars() {
  const n = await cached('emufive-stars', `https://api.github.com/repos/${REPO}`, async r => (await r.json()).stargazers_count);
  if (typeof n !== 'number') return;
  const s = n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(n);
  document.querySelectorAll('[data-stars]').forEach(e => { e.textContent = s; });
}

// the version written in the page: answers kept from before a new release are not used any more
const PAGE = document.querySelector('[data-version]')?.textContent.trim() || '';

async function cached(key, url, read) {
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && c.page === PAGE && Date.now() - c.t < TTL) return c.v;
  } catch {}
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const v = await read(r);
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), page: PAGE, v })); } catch {}
  return v;
}

/* ---------- a small Markdown reader for release notes */
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a class="link" href="$2">$1</a>');
}
function markdown(md) {
  const out = []; let list = false, table = false, code = null, para = [];
  const flush = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
  const endList = () => { if (list) { out.push('</ul>'); list = false; } };
  const endTable = () => { if (table) { out.push('</table>'); table = false; } };
  for (const raw of md.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (code !== null) {
      if (line.startsWith('```')) { out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); code = null; }
      else code.push(raw);
      continue;
    }
    if (line.startsWith('```')) { flush(); endList(); code = []; continue; }
    if (line.startsWith('|')) { // a table: its first row is the head, the |---| line is skipped
      if (/^[|\s:-]+$/.test(line)) continue;
      const cells = line.replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
      if (table) out.push('<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>');
      else { flush(); endList(); table = true; out.push('<table class="log__table"><tr>' + cells.map(c => `<th scope="col">${c}</th>`).join('') + '</tr>'); }
      continue;
    }
    endTable();
    const h = line.match(/^(#{1,6})\s+(.*)/);
    if (h) { flush(); endList(); out.push('<p class="log__sub">' + inline(h[2]) + '</p>'); continue; }
    const li = line.match(/^\s*[-*]\s+(.*)/);
    if (li) { flush(); if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + inline(li[1]) + '</li>'); continue; }
    if (!line.trim()) { flush(); endList(); continue; }
    endList(); para.push(line.trim());
  }
  flush(); endList(); endTable();
  return out.join('');
}

/* ---------- releases: version, counts, changelog */
// The changelog shows what is new. How to update or install has its own place on the page and is in
// the full release on GitHub, so those sections and lines are left out.
function whatsNew(body) {
  let skip = false;
  return body.replace(/\r/g, '').split('\n').filter(line => {
    const h = line.match(/^#{2,4}\s+(.*)/);
    if (h) skip = /^(updat(e|ing)|new installs?|install(ing)?|download)\b/i.test(h[1]);
    return !skip && !/^(to update|new installs?)\b/i.test(line);
  }).join('\n').trim();
}
// GitHub's API allows 60 calls an hour per address. Over that, the list comes from releases.json
// (tools/update-releases.py), and a version newer than it from the changelog in the README, which
// is updated with every release.
async function releasesWithoutApi() {
  const saved = await fetch(new URL('releases.json', import.meta.url)).then(r => r.ok ? r.json() : []).catch(() => []);
  const readme = await cached('emufive-readme', `https://raw.githubusercontent.com/${REPO}/main/README.md`, r => r.text()).catch(() => '');
  const m = readme.replace(/\r/g, '').match(/\n### (\d+\.\d+[\w.-]*) \((\d{4}-\d\d-\d\d)\)\n([\s\S]*?)(?=\nTo update from|\n#{2,3} )/);
  if (m && !saved.some(x => x.tag === m[1])) saved.unshift({ tag: m[1], name: '', date: m[2], body: m[3], url: `https://github.com/${REPO}/releases/latest` });
  return saved;
}
async function releases() {
  const list = await cached('emufive-releases', `https://api.github.com/repos/${REPO}/releases?per_page=100`, async r =>
    (await r.json()).filter(x => !x.draft && !x.prerelease).map(x => ({
      tag: x.tag_name.replace(/^v/, ''), name: x.name, date: x.published_at, body: x.body || '', url: x.html_url
    }))).catch(releasesWithoutApi);
  if (!list.length) return;
  const latest = list[0];
  $$('[data-version]').forEach(e => { e.textContent = latest.tag; });
  const first = list[list.length - 1];
  const since = $('#changelog-h .muted');
  if (since) since.innerHTML = T('_since', '{n} releases since {date}.', { n: `<span data-release-count>${list.length}</span>`, date: day(first.date) });

  const box = $('#release-list'), notes = $('#release-notes');
  box.innerHTML = list.map((x, i) =>
    `<button class="log__item" type="button" role="tab" id="rel-${i}" aria-controls="release-notes" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" title="${day(x.date)}">${esc(x.tag)}</button>`).join('');
  const show = i => {
    const x = list[i];
    let body = x.body, title = `EmuFive ${x.tag}`;
    const m = body.match(/^\s*##\s+(.*)\n/);
    if (m) { title = m[1]; body = body.slice(m[0].length); }
    const news = whatsNew(body);
    notes.innerHTML = `<p class="log__date">${day(x.date)}</p><p class="log__title">${inline(title)}</p>${markdown(news)}<a class="link log__more" href="${esc(x.url)}">${T('_read_release', 'Read the release on GitHub')}</a>`;
    notes.setAttribute('aria-labelledby', `rel-${i}`);
    // notes longer than the panel are cut at a whole block (a list item, a paragraph), never mid-line;
    // the link under them opens the full release
    const more = notes.querySelector('.log__more');
    const blocks = () => [...notes.querySelectorAll(':scope > :not(.log__date, .log__title, .log__more, ul, table), :scope > ul > li, :scope > table tr')];
    let cut = news.length < body.trim().length;
    while (notes.scrollHeight > notes.clientHeight + 1) {
      const b = blocks().pop();
      if (!b) break;
      const ul = b.matches('li, tr') ? b.parentElement.closest('ul, table') : null; // the list or table it stands in
      b.remove(); cut = true;
      if (ul && !ul.querySelector('li, td')) ul.remove();
    }
    // a heading left with nothing under it goes too
    let prev = more.previousElementSibling;
    while (prev && prev.classList.contains('log__sub')) { const q = prev.previousElementSibling; prev.remove(); prev = q; }
    if (cut) more.textContent = T('_read_full', 'Read the full release on GitHub');
    $$('.log__item', box).forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
  };
  box.addEventListener('click', e => { const b = e.target.closest('.log__item'); if (b) show($$('.log__item', box).indexOf(b)); });
  box.addEventListener('keydown', e => {
    const items = $$('.log__item', box), i = items.indexOf(document.activeElement);
    if (i < 0) return;
    const n = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1 }[e.key];
    if (n === undefined || !items[n]) return;
    e.preventDefault(); items[n].focus(); show(n);
  });
  show(0);
}

/* ---------- games: the two README tables */
function tableRows(readme, summary) {
  const part = readme.split(summary)[1];
  if (!part) return null;
  return part.split('</details>')[0].split('\n').map(l => l.trim())
    .filter(l => l.startsWith('|') && !l.startsWith('|---') && !l.startsWith('| Game |'))
    .map(l => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
}
async function games() {
  const readme = await cached('emufive-readme', `https://raw.githubusercontent.com/${REPO}/main/README.md`, r => r.text());
  for (const [id, summary] of [['works', T('_works_sum', 'Games that work')], ['notyet', T('_notyet_sum', "Games that don't work yet")]]) {
    const rows = tableRows(readme, summary);
    if (!rows || !rows.length) continue;
    $('#' + id).innerHTML = rows.map(c => '<tr>' + c.map(x => `<td>${inline(x)}</td>`).join('') + '</tr>').join('');
  }
  counts(); filter();
}
function counts() {
  for (const id of ['works', 'notyet']) $$(`[data-count="${id}"]`).forEach(e => { e.textContent = $$(`#${id} tr`).length; });
}
let mode = 'works', page = 0, starts = [0];
function matches() {
  const q = ($('#game-search').value || '').trim().toLowerCase();
  const rows = [];
  for (const id of ['works', 'notyet']) {
    const body = $('#' + id), on = mode === 'all' || mode === id;
    body.hidden = !on;
    $$('tr', body).forEach(tr => { tr.hidden = true; if (on && (!q || tr.textContent.toLowerCase().includes(q))) rows.push(tr); });
  }
  return rows;
}
// show as many whole rows as the box holds, from the page's first row
function render() {
  const rows = matches(), box = $('.games__box');
  if (page >= starts.length) page = starts.length - 1;
  const from = starts[page] || 0;
  let shown = 0;
  for (let i = from; i < rows.length; i++) {
    rows[i].hidden = false;
    if (box.scrollHeight > box.clientHeight + 1 && shown > 0) { rows[i].hidden = true; break; }
    shown++;
  }
  const next = from + shown;
  starts[page + 1] = next < rows.length ? next : undefined;
  starts.length = next < rows.length ? page + 2 : page + 1;
  $('.games__none').hidden = rows.length > 0;
  $('[data-page="-1"]').disabled = page === 0;
  $('[data-page="1"]').disabled = next >= rows.length;
  $('[data-page-label]').textContent = rows.length ? T('_page', '{a} to {b} of {n}', { a: from + 1, b: next, n: rows.length }) : '';
}
function filter() { page = 0; starts = [0]; render(); }
function gameControls() {
  const tabs = $$('#games [data-filter]');
  tabs.forEach(t => t.addEventListener('click', () => {
    mode = t.dataset.filter;
    tabs.forEach(x => x.setAttribute('aria-selected', x === t));
    filter();
  }));
  $('#game-search').addEventListener('input', () => {
    // a search looks in both lists
    if ($('#game-search').value.trim() && mode !== 'all') { mode = 'all'; tabs.forEach(x => x.setAttribute('aria-selected', x.dataset.filter === 'all')); }
    filter();
  });
  $$('[data-page]').forEach(b => b.addEventListener('click', () => { page = Math.max(0, page + +b.dataset.page); render(); }));
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(filter, 150); });
  counts(); filter();
}

/* the layouts section: the two home screen layouts, switched by a click */
$$('.shot-tab').forEach(t => t.addEventListener('click', () => {
  $$('.shot-tab').forEach(x => x.setAttribute('aria-selected', x === t));
  $$('[data-shot-img]').forEach(img => { img.hidden = img.dataset.shotImg !== t.dataset.shot; });
}));

try { gameControls(); } catch (e) { console.warn('EmuFive: game controls', e); }

await I.ready;
releases().catch(e => console.warn('EmuFive: releases not loaded', e));
games().catch(e => console.warn('EmuFive: game list not loaded', e));
stars().catch(e => console.warn('EmuFive: stars not loaded', e));

/* the holographic flow line: one path from the parts section to the footer, in the side margins,
   crossing the page between sections; it draws itself as the page scrolls, glows where it turns */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'flow'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs>
    <linearGradient id="holo" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1600" spreadMethod="reflect">
      <stop offset="0" stop-color="#f3dfa8"/><stop offset=".33" stop-color="#d9cbff"/>
      <stop offset=".66" stop-color="#c2e8ff"/><stop offset="1" stop-color="#f3dfa8"/>
      <animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="0 3200" dur="9s" repeatCount="indefinite"/>
    </linearGradient>
    <radialGradient id="holo-glow"><stop offset="0" stop-color="#f3dfa8" stop-opacity=".32"/><stop offset=".5" stop-color="#d9cbff" stop-opacity=".1"/><stop offset="1" stop-color="#c2e8ff" stop-opacity="0"/></radialGradient>
  </defs><g class="flow__glows"></g>
  <path class="flow__halo" fill="none" stroke="url(#holo)" stroke-linecap="round" pathLength="1"/>
  <path class="flow__line" fill="none" stroke="url(#holo)" stroke-linecap="round" pathLength="1"/>
  <g class="flow__tip"><circle class="flow__ring" r="5"/><circle class="flow__ring flow__ring--2" r="5"/><circle class="flow__core" r="4"/></g>`;
  document.body.prepend(svg);
  const paths = svg.querySelectorAll('path'), tip = svg.querySelector('.flow__tip'), glows = svg.querySelector('.flow__glows');
  let top = 0, bottom = 0, len = 0;

  function build() {
    const secs = [...document.querySelectorAll('main > section:not(.hero), footer.closing')];
    if (!secs.length) return;
    const W = document.documentElement.clientWidth, H = document.documentElement.scrollHeight;
    const wrap = secs[0].querySelector('.wrap').getBoundingClientRect();
    const g = Math.max(10, wrap.left / 2), L = g, R = W - g;
    svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const y = el => el.getBoundingClientRect().top + scrollY;
    const turns = [];
    let side = L, d = `M ${W / 2} ${y(secs[0]) - 40} C ${W / 2} ${y(secs[0]) + 20}, ${L} ${y(secs[0]) + 10}, ${L} ${y(secs[0]) + 90}`;
    turns.push([L, y(secs[0]) + 90]);
    for (let i = 1; i < secs.length; i++) {
      const b = y(secs[i]), next = side === L ? R : L;
      d += ` L ${side} ${b - 70} C ${side} ${b}, ${next} ${b - 10}, ${next} ${b + 70}`;
      turns.push([side, b - 70], [next, b + 70]);
      side = next;
    }
    const end = H - 40;
    d += ` L ${side} ${end}`;
    paths.forEach(p => p.setAttribute('d', d));
    const r = Math.max(120, Math.min(260, W / 6));
    glows.innerHTML = turns.map(([x, ty]) => `<circle class="flow__glow" cx="${x}" cy="${ty}" r="${r}" fill="url(#holo-glow)"/>`).join('');
    top = y(secs[0]) - 40; bottom = end; len = paths[1].getTotalLength();
    draw();
  }
  function draw() {
    // follows the scroll also with reduced motion: it only moves when the reader scrolls
    const reach = Math.min(1, Math.max(0, (scrollY + innerHeight * .75 - top) / (bottom - top)));
    paths.forEach(p => { p.style.strokeDasharray = '1'; p.style.strokeDashoffset = String(1 - reach); });
    const pt = paths[1].getPointAtLength(len * reach);
    tip.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
    tip.style.opacity = reach > 0 ? 1 : 0;
  }
  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }, { passive: true });
  new ResizeObserver(() => build()).observe(document.body);
  build();
})();

/* menu and in-page links scroll smoothly to their section (also when the system asks for less motion,
   which turns the CSS smooth scroll off) */
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const id = a.getAttribute('href').slice(1);
  const el = id ? document.getElementById(id) : null;
  if (!el && id !== 'top' && id !== '') return;
  e.preventDefault();
  // close the phone menu first (it locks the page scroll), the same way its own button does
  const nav = document.querySelector('.nav.is-open');
  if (nav) nav.querySelector('.nav__toggle')?.click();
  const from = scrollY, to = el ? el.getBoundingClientRect().top + scrollY : 0, dist = to - from;
  const dur = Math.min(1100, 450 + Math.abs(dist) * .12), t0 = performance.now();
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  (function step(now) {
    const t = Math.min(1, (now - t0) / dur);
    scrollTo(0, from + dist * ease(t));
    if (t < 1) requestAnimationFrame(step);
    else history.pushState(null, '', '#' + id);
  })(t0);
}, true);

/* links to other sites open in a new tab, also the ones drawn from GitHub data (release notes) */
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="http"]');
  if (a && a.host !== location.host) { a.target = '_blank'; a.rel = 'noopener'; }
}, true);

/* keep the structured data's version in step with the latest release */
addEventListener('load', () => setTimeout(() => {
  const v = document.querySelector('[data-version]')?.textContent.trim(), ld = document.querySelector('script[type="application/ld+json"]');
  if (!v || !ld) return;
  try { const j = JSON.parse(ld.textContent); j.softwareVersion = v; ld.textContent = JSON.stringify(j); } catch {}
}, 3000));

// back to top: the button shows after one screen of scrolling; the smooth scroll handler takes the click
{
  const b = document.querySelector('.to-top');
  if (b) {
    const on = () => b.classList.toggle('is-on', scrollY > innerHeight * 0.8);
    addEventListener('scroll', on, { passive: true }); on();
  }
}
