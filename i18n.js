// Language. Translates the app's own text (menus, headings, buttons, settings) by swapping it in the page, so the English
// text in the HTML stays the single source. What you type and medicine names are never changed. Add a language by adding
// a dictionary below and an option to the Language setting.  Strings: English -> translation.
(function () {
  const D = {}, RULES = {};                                             // languages come from lang-*.js files: window.MM_LANGS = { hi: { dict, rules } }
  Object.entries(window.MM_LANGS || {}).forEach(([k, v]) => { D[k] = v.dict; RULES[k] = v.rules || []; });
  const rec = new WeakMap(), ATTRS = ['placeholder', 'aria-label', 'title', 'data-tip', 'alt'], SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
  let lang = 'en', obs, busy = false;
  const tr = en => {
    const d = D[lang]; if (!d) return null; const k = en.trim(); if (!k) return null; if (d[k]) return en.replace(k, d[k]);
    for (const [re, f] of RULES[lang] || []) { const m = k.match(re); if (m) return en.replace(k, f(...m.slice(1))); } return null;
  };
  function text(n) {
    const cur = n.nodeValue, r = rec.get(n), en = r && cur === r.shown ? r.en : cur, out = lang === 'en' ? null : tr(en);
    if (out != null && out !== cur) { n.nodeValue = out; rec.set(n, { en, shown: out }); }
    else if (out == null && r && cur === r.shown && lang === 'en') { n.nodeValue = r.en; rec.delete(n); }
    else if (out == null && r && cur === r.shown) { n.nodeValue = r.en; rec.delete(n); }
  }
  function attr(el, a) {
    const cur = el.getAttribute(a); if (cur == null) return; const key = '_mm_' + a, r = el[key], en = r && cur === r.shown ? r.en : cur, out = lang === 'en' ? null : tr(en);
    if (out != null && out !== cur) { el.setAttribute(a, out); el[key] = { en, shown: out }; } else if (r && cur === r.shown) { el.setAttribute(a, r.en); el[key] = null; }
  }
  function walk(root) {
    if (root.nodeType === 3) return text(root); if (root.nodeType !== 1 || SKIP.has(root.tagName) || root.closest('[data-nt]')) return;
    ATTRS.forEach(a => attr(root, a));
    for (const c of root.childNodes) walk(c);
  }
  function run(root) { busy = true; try { walk(root || document.body); if (!root) { const t = document.querySelector('title'); if (t) text(t.firstChild); } } finally { busy = false; if (obs) obs.takeRecords(); } }
  function start() {
    obs = new MutationObserver(ms => { if (busy) return; busy = true;
      try { for (const m of ms) { if (m.type === 'characterData') text(m.target); else if (m.type === 'attributes') attr(m.target, m.attributeName); else m.addedNodes.forEach(n => walk(n)); } } finally { busy = false; obs.takeRecords(); } });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function set(l) { lang = D[l] ? l : 'en'; document.documentElement.lang = lang; run(); }
  document.addEventListener('mm:applied', () => { if (S.lang !== lang) set(S.lang); });
  window.MMi18n = { D, RULES, set, run, tr: s => (lang === 'en' ? s : tr(s) || s) };
  start(); set(typeof S !== 'undefined' ? S.lang : 'en');
})();
