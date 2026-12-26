/* EmuFive site languages. Picks the language (?lang=, then the saved choice, then the browser's),
   sets lang and dir on <html>, loads i18n/<lang>.json and swaps every [data-i18n] text.
   English is the HTML itself. window.I18N = { lang, ready, t(key, english, values) }. */
(function () {
  var LANGS = { 'en': 'English', 'ar': 'العربية', 'zh-CN': '中文', 'fr': 'Français', 'es': 'Español', 'de': 'Deutsch', 'it': 'Italiano', 'pt-BR': 'Português', 'tr': 'Türkçe' };
  function norm(l) {
    if (!l) return null;
    var low = String(l).toLowerCase();
    for (var k in LANGS) if (k.toLowerCase() === low) return k;
    var b = low.split('-')[0];
    if (b === 'zh') return 'zh-CN';
    if (b === 'pt') return 'pt-BR';
    return LANGS[b] ? b : null;
  }
  var root = document.documentElement;
  var fixed = norm(root.getAttribute('data-page-lang'));   // a built page: /ar/, /fr/ ... already in its language
  var q = new URLSearchParams(location.search).get('lang'), saved = null;
  try { saved = localStorage.getItem('lang'); } catch (e) {}
  var lang = fixed || norm(q) || norm(saved);
  if (!lang) { var nl = navigator.languages || [navigator.language]; for (var i = 0; i < nl.length && !lang; i++) lang = norm(nl[i]); }
  lang = lang || 'en';
  if (q || fixed) try { localStorage.setItem('lang', lang); } catch (e) {}
  // the English home page sends other languages to their own page (old ?lang= links too)
  if (!fixed && lang !== 'en' && root.hasAttribute('data-home')) {
    root.classList.add('i18n-wait');
    location.replace('/' + lang + '/' + location.hash);
    return;
  }

  root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  var base = (document.currentScript && document.currentScript.src || '').replace(/i18n\.js(\?.*)?$/, '');
  var dict = {};

  if (lang !== 'en') {
    if (!fixed) root.classList.add('i18n-wait');
    setTimeout(function () { root.classList.remove('i18n-wait'); }, 2500);
    var font = { 'ar': 'IBM+Plex+Sans+Arabic:wght@400;500;600;700', 'zh-CN': 'Noto+Sans+SC:wght@400;500;700' }[lang];
    if (font) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + font + '&display=swap'; document.head.appendChild(l); }
  }

  function fill(s, v) { return v ? s.replace(/\{(\w+)\}/g, function (m, k) { return k in v ? v[k] : m; }) : s; }
  function t(key, english, values) { return fill(dict[key] || english, values); }

  /* a translation writes bare tags (<a>, <code>, <span>); each takes the full tag, with its
     attributes, from the English HTML, in order */
  function rebuild(el, s) {
    var queue = {};
    el.innerHTML.replace(/<([a-z0-9]+)\b[^>]*>/gi, function (m, n) { (queue[n.toLowerCase()] = queue[n.toLowerCase()] || []).push(m); return m; });
    return s.replace(/<([a-z0-9]+)>/gi, function (m, n) { var qn = queue[n.toLowerCase()]; return qn && qn.length ? qn.shift() : m; });
  }
  var LIVE = '[data-version],[data-count],[data-release-count]';
  function apply() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var s = dict[el.getAttribute('data-i18n')];
      if (!s) return;
      if (s.indexOf('<') < 0) {
        if (el.querySelector('svg')) {
          var done = false;
          [].slice.call(el.childNodes).forEach(function (n) { if (n.nodeType === 3 && n.nodeValue.trim()) { n.nodeValue = done ? '' : s; done = true; } });
        } else el.textContent = s;
        return;
      }
      var live = [].map.call(el.querySelectorAll(LIVE), function (x) { return x.textContent; });
      el.innerHTML = rebuild(el, s);
      [].forEach.call(el.querySelectorAll(LIVE), function (x, i) { if (live[i] != null) x.textContent = live[i]; });
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) { var s = dict[el.getAttribute('data-i18n-aria')]; if (s) el.setAttribute('aria-label', s); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) { var s = dict[el.getAttribute('data-i18n-placeholder')]; if (s) el.placeholder = s; });
    if (dict._404_h && document.querySelector('.nf')) document.title = dict._404_h + ' | EmuFive';
    else {
      if (dict._title) document.title = dict._title;
      // the page's own address, description and share tags follow the language
      var here = 'https://emufive.github.io/' + (lang === 'en' ? '' : lang + '/');
      var LOC = { 'ar': 'ar_AR', 'zh-CN': 'zh_CN', 'fr': 'fr_FR', 'es': 'es_ES', 'de': 'de_DE', 'it': 'it_IT', 'pt-BR': 'pt_BR', 'tr': 'tr_TR' };
      var set = function (sel, attr, v) { var m = document.querySelector(sel); if (m && v) m.setAttribute(attr, v); };
      set('link[rel="canonical"]', 'href', here);
      set('meta[property="og:url"]', 'content', here);
      set('meta[property="og:title"]', 'content', dict._title);
      set('meta[property="og:description"]', 'content', dict._desc);
      set('meta[property="og:locale"]', 'content', LOC[lang]);
      set('meta[name="twitter:title"]', 'content', dict._title);
      set('meta[name="twitter:description"]', 'content', dict._desc);
    var d = document.querySelector('meta[name="description"]'); if (d && dict._desc) d.content = dict._desc;
    }
  }
  /* the diagram draws its own labels from JSON: swap them by their English text once drawn */
  function diagram() {
    var map = dict._dg; if (!map) return;
    var run = function () {
      document.querySelectorAll('.dg-label, .dg-meta, .dg-cap__l').forEach(function (e) {
        var k = e.getAttribute('data-en') || e.textContent.trim();
        if (map[k] && e.textContent !== map[k]) { e.setAttribute('data-en', k); e.textContent = map[k]; }
      });
    };
    run();
    document.querySelectorAll('.dg').forEach(function (dg) {
      var mo = new MutationObserver(run); mo.observe(dg, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 8000);
    });
  }
  function marks() {
    document.querySelectorAll('[data-lang-link]').forEach(function (a) {
      var on = a.getAttribute('hreflang') === lang;
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-lang-now]').forEach(function (s) { s.textContent = LANGS[lang]; });
    document.querySelectorAll('[data-i18n-lang]').forEach(function (s) { s.textContent = t('_lang', 'Language'); });
  }
  var loaded = lang === 'en' ? Promise.resolve({}) :
    fetch(base + 'i18n/' + lang + '.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
  var domReady = new Promise(function (r) { if (document.readyState !== 'loading') r(); else document.addEventListener('DOMContentLoaded', r); });
  var ready = Promise.all([loaded, domReady]).then(function (res) {
    dict = res[0] || {};
    if (lang !== 'en') { apply(); diagram(); }
    marks();
    root.classList.remove('i18n-wait');
  });
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.lang[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') document.querySelectorAll('details.lang[open]').forEach(function (d) { d.open = false; d.querySelector('summary').focus(); });
  });
  window.I18N = { lang: lang, ready: ready, t: t, langs: LANGS };
})();
