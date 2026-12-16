// Views, landing pond, dashboard, timeline, medicines and symptom tracker. Data comes from app.js through the 'mm:data' event.
(function () {
  const $ = id => document.getElementById(id), Q = s => [...document.querySelectorAll(s)];
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const APP = ['home', 'schedule', 'medicines', 'symptoms', 'health', 'settings'];
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  let session = false, cur = 'landing', data = { meds: [], taken: new Set() }, sym = [], filt = 'attn', hub = 'sym';

  // ---------- Landing pond: touch ripples, drifting lily pads, koi that swim away from your finger ----------
  // State (fish, pads, ripples) lives here for the whole visit, so leaving and returning to the page does not reset it.
  const pond = (() => {
    const cv = $('pond'), ctx = cv.getContext('2d'), lo = document.createElement('canvas'), lc = lo.getContext('2d');
    const S = 5, KEY = 'mm_pond2', rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w, h, a, b, bg, img, raf = 0, t = 0, rain = 0, ready = false, fish = [], pads = [], touch = { x: -999, y: -999, t: -1e9 };
    function sizeWater(W, H) {                           // rebuilds only the water grid and background, never the fish or pads
      cv.width = W; cv.height = H; w = Math.ceil(W / S); h = Math.ceil(H / S); lo.width = w; lo.height = h; a = new Float32Array(w * h); b = new Float32Array(w * h);
      const g = lc.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0a6fc2'); g.addColorStop(.55, '#064a9c'); g.addColorStop(1, '#083a7a'); lc.fillStyle = g; lc.fillRect(0, 0, w, h);
      [[.2, .25, '#00d4ff66'], [.85, .75, '#7b4dff55'], [.75, .15, '#00e0b866']].forEach(([x, y, c]) => {
        const r = lc.createRadialGradient(x * w, y * h, 0, x * w, y * h, w * .45); r.addColorStop(0, c); r.addColorStop(1, c.slice(0, 7) + '00'); lc.fillStyle = r; lc.fillRect(0, 0, w, h); });
      bg = lc.getImageData(0, 0, w, h).data; img = lc.createImageData(w, h); img.data.set(bg);
    }
    const trail = f => { f.p = Array.from({ length: 170 }, (_, k) => [f.x - Math.cos(f.a) * k, f.y - Math.sin(f.a) * k]); };
    function seed(W, H) {
      fish = ['#ff6a1a', '#ffffff', '#ffc21a', '#ff3d5a', '#fff3e0'].map(c => ({ x: Math.random() * W, y: Math.random() * H, a: Math.random() * 6.28, v: .8 + Math.random() * .4, s: .8 + Math.random() * .5, c }));
      pads = [...Array(6)].map(() => ({ x: Math.random() * W, y: Math.random() * H, r: 22 + Math.random() * 26, a: Math.random() * 6.28 })); fish.forEach(trail);
    }
    function restore(W, H) {                             // e.g. after a refresh: put everything back where it was
      try { const s = JSON.parse(sessionStorage.getItem(KEY)); if (!s || !s.fish || !s.pads) return false;
        fish = s.fish.map(f => ({ ...f, x: f.x * W, y: f.y * H })); pads = s.pads.map(p => ({ ...p, x: p.x * W, y: p.y * H })); fish.forEach(trail); return true; } catch (e) { return false; }
    }
    function save() { try { sessionStorage.setItem(KEY, JSON.stringify({ fish: fish.map(f => ({ x: f.x / cv.width, y: f.y / cv.height, a: f.a, v: f.v, s: f.s, c: f.c })), pads: pads.map(p => ({ x: p.x / cv.width, y: p.y / cv.height, r: p.r, a: p.a })) })); } catch (e) {} }
    function init() { const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return; sizeWater(W, H); if (!restore(W, H)) seed(W, H); ready = true; }
    function resize() {                                  // keep fish and pads, scaled; ignore the small height changes of a phone's address bar
      const W = cv.clientWidth, H = cv.clientHeight; if (!ready || !W || !H) return; const ow = cv.width, oh = cv.height;
      if (Math.abs(W - ow) < 24 && Math.abs(H - oh) < Math.max(120, oh * .25)) return;
      const kx = W / ow, ky = H / oh; fish.forEach(f => { f.x *= kx; f.y *= ky; trail(f); }); pads.forEach(p => { p.x *= kx; p.y *= ky; }); sizeWater(W, H);
    }
    function drop(x, y, s) {
      const cx = x / S | 0, cy = y / S | 0;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const X = cx + i, Y = cy + j;
        if (X > 0 && Y > 0 && X < w - 1 && Y < h - 1) a[Y * w + X] += s * Math.max(0, 1 - Math.hypot(i, j) / 5); }
    }
    function water() {                                   // wave equation on a small grid, then light + bend the background
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; b[i] = ((a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) / 2 - b[i]) * .982; }
      [a, b] = [b, a]; const d = img.data;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, dx = a[i + 1] - a[i - 1], dy = a[i + w] - a[i - w];
        const sx = Math.min(w - 1, Math.max(0, x + dx * .6 | 0)), sy = Math.min(h - 1, Math.max(0, y + dy * .6 | 0)), s = (sy * w + sx) * 4, k = i * 4, l = (dx + dy) * 3;
        d[k] = bg[s] + l; d[k + 1] = bg[s + 1] + l; d[k + 2] = bg[s + 2] + l; d[k + 3] = 255; }
      lc.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(lo, 0, 0, cv.width, cv.height);
    }
    function pad(p) {
      ctx.save(); ctx.translate(p.x + Math.sin(t / 2500 + p.a) * 4, p.y + Math.cos(t / 3100 + p.a) * 3); ctx.rotate(p.a);
      ctx.fillStyle = 'rgba(46,204,113,.85)'; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, p.r, .3, 6.28 - .3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    function body(f) {                                   // 10 points spaced evenly ALONG the swim path, so the body stays joined at any speed
      const out = [f.p[0]], gap = 9 * f.s, p = f.p; let acc = 0, next = gap;
      for (let k = 1; k < p.length && out.length < 10; k++) { const d = Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
        while (acc + d >= next && out.length < 10) { const u = (next - acc) / (d || 1); out.push([p[k - 1][0] + (p[k][0] - p[k - 1][0]) * u, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * u]); next += gap; } acc += d; }
      while (out.length < 10) out.push(p[p.length - 1]); return out;
    }
    function koi(f) {
      const W = cv.width, H = cv.height, near = Math.hypot(f.x - touch.x, f.y - touch.y), scared = t - touch.t < 2500 && near < 240;
      if (scared) f.a = Math.atan2(f.y - touch.y, f.x - touch.x) + Math.sin(t / 200) * .3; else f.a += Math.sin(t / 900 + f.s * 9) * .02;
      if (f.x < 30 || f.x > W - 30 || f.y < 30 || f.y > H - 30) { const d = Math.atan2(H / 2 - f.y, W / 2 - f.x) - f.a; f.a += Math.atan2(Math.sin(d), Math.cos(d)) * .05; }
      const sp = (scared ? 2.6 : 1) * f.v; f.x += Math.cos(f.a) * sp; f.y += Math.sin(f.a) * sp;
      f.p.unshift([f.x, f.y]); if (f.p.length > 170) f.p.pop(); if (scared && Math.random() < .15) drop(f.x, f.y, 2.5);
      const B = body(f), R = [9, 11, 11, 10, 8, 6, 5, 3, 2];
      [['rgba(20,20,20,.18)', 7], [f.c, 0]].forEach(([c, o]) => { ctx.fillStyle = c;
        R.forEach((r, i) => { ctx.beginPath(); ctx.arc(B[i][0] + o, B[i][1] + o * 1.4, r * f.s, 0, 6.28); ctx.fill(); });
        const q = B[9], e = B[8], ang = Math.atan2(q[1] - e[1], q[0] - e[0]) + Math.sin(t / 140) * .25;
        ctx.globalAlpha = .75; ctx.beginPath(); ctx.moveTo(q[0] + o, q[1] + o * 1.4);
        ctx.lineTo(q[0] + o + Math.cos(ang + .5) * 24 * f.s, q[1] + o * 1.4 + Math.sin(ang + .5) * 24 * f.s);
        ctx.lineTo(q[0] + o + Math.cos(ang - .5) * 24 * f.s, q[1] + o * 1.4 + Math.sin(ang - .5) * 24 * f.s); ctx.fill(); ctx.globalAlpha = 1; });
    }
    function draw() { water(); pads.forEach(pad); fish.forEach(koi); }
    function frame() { t = performance.now(); if (t - rain > 1800) { rain = t; drop(Math.random() * cv.width, Math.random() * cv.height, 5); } draw(); raf = requestAnimationFrame(frame); }
    const poke = (e, s) => { const r = cv.getBoundingClientRect(); touch = { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; if (ready) drop(touch.x, touch.y, s); };
    cv.addEventListener('pointermove', e => poke(e, 3)); cv.addEventListener('pointerdown', e => poke(e, 9));
    let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 150); }); addEventListener('pagehide', () => { if (ready) save(); });
    return { start() { if (raf) return; if (!ready) init(); else resize(); if (!ready) return; t = performance.now(); if (rm) draw(); else raf = requestAnimationFrame(frame); },
             stop() { cancelAnimationFrame(raf); raf = 0; if (ready) save(); }, debug: () => ({ ready, fish: fish.map(f => [Math.round(f.x), Math.round(f.y)]), pads: pads.map(p => [Math.round(p.x), Math.round(p.y)]), size: [cv.width, cv.height] }) };
  })();
  window.MMPond = pond;

  // ---------- Small helpers: icons, toast, dialog ----------
  const ic = (n, c) => MMIcon(n, c);
  const ib = (icon, tip, cls, fn) => { const b = mk('button', 'ib alt ' + (cls || '')); b.append(ic(icon)); b.dataset.tip = tip; b.setAttribute('aria-label', tip); if (fn) b.onclick = fn; return b; };
  let toastT = 0;
  function toast(msg, action) {
    let t = $('toast'); if (!t) { t = mk('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.replaceChildren(mk('span', '', msg)); if (action) { const b = mk('button', '', action.label); b.onclick = () => { t.hidden = true; action.fn(); }; t.append(b); }
    t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, action ? 7000 : 3500);
  }
  function ask({ title, body, actions, icon }) {                    // small modal; resolves with the chosen action's value (null on Escape / outside tap)
    return new Promise(res => {
      const prev = document.activeElement, w = mk('div'), box = mk('div', 'box'); w.id = 'dlg'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', title);
      const h = mk('div', 'ch'); const ci = mk('span', 'chip-i due'); ci.append(ic(icon || 'bellRing')); h.append(ci, mk('h2', '', title)); box.append(h);
      if (body) box.append(mk('p', 'mu', body)); const row = mk('div', 'opts2');
      const done = v => { w.remove(); document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); res(v); }, esc = e => { if (e.key === 'Escape') done(null); };
      actions.forEach(a => { const b = mk('button', a.cls || 'alt', a.label); b.onclick = () => done(a.value); row.append(b); });
      box.append(row); w.append(box); w.onclick = e => { if (e.target === w) done(null); }; document.body.append(w); document.addEventListener('keydown', esc); (row.querySelector('.solid') || row.firstChild).focus();
    });
  }

  // ---------- Router ----------
  const fmt = t => { const h = +t.slice(0, 2); return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`; };
  const badge = (s, extra) => { const b = mk('span', 'badge b-' + s); b.append(ic({ taken: 'check', missed: 'alert', due: 'bellRing', up: 'clock', snz: 'snooze' }[s]), document.createTextNode(extra || ST[s])); return b; };
  const start = location.hash.slice(1); let want = APP.includes(start) ? start : null, userKey = 'user'; const ALL = ['landing', 'login', 'register', ...APP];
  function go(v, o = {}) {                               // o.pop: came from back/forward; o.replace: do not add a history entry
    if (v === 'brand') v = session ? 'home' : 'landing';
    if (!ALL.includes(v)) v = session ? 'home' : 'landing';
    if (APP.includes(v) && !session) v = 'login';
    cur = v; Q('[data-v]').forEach(e => e.hidden = e.dataset.v !== v);
    Q('#nav button').forEach(b => { const on = b.dataset.go === v; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    if (!o.pop) { const same = history.state && history.state.v === v; history[o.replace || same ? 'replaceState' : 'pushState']({ v }, '', '#' + v); scrollTo(0, 0); }
    if (v === 'landing') pond.start(); else pond.stop();
    if (v === 'home') { greet(); celebrateIfPending(); }
    window.dispatchEvent(new CustomEvent('mm:view', { detail: v }));
  }
  addEventListener('popstate', e => go((e.state && e.state.v) || location.hash.slice(1) || 'landing', { pop: true }));
  document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); } });
  $('enter').onclick = $('enter2').onclick = () => go(session ? 'home' : 'register');
  $('scrollDown').onclick = () => $('problems').scrollIntoView({ behavior: 'smooth' });

  // ---------- Display menu (header) and the same controls inside Settings ----------
  const dBtn = $('dispBtn'), dMenu = $('dispMenu');
  $('appearBox').append(...[...dMenu.children].map(c => c.cloneNode(true)));
  const closeMenu = () => { dMenu.hidden = true; dBtn.setAttribute('aria-expanded', 'false'); };
  const syncMenu = () => Q('button[data-k]').forEach(b => b.setAttribute('aria-pressed', String($(b.dataset.k).value === b.dataset.val)));
  dBtn.onclick = e => { e.stopPropagation(); dMenu.hidden = !dMenu.hidden; dBtn.setAttribute('aria-expanded', String(!dMenu.hidden)); syncMenu(); };
  document.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { const s = $(b.dataset.k); s.value = b.dataset.val; s.dispatchEvent(new Event('change')); syncMenu(); if (dMenu.contains(b)) { closeMenu(); dBtn.focus(); } return; }
    if (!dMenu.hidden && !dMenu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); closeDrawer(); } });
  syncMenu();

  // ---------- Accounts ----------
  Q('[data-toggle]').forEach(b => b.onclick = () => { const p = $(b.dataset.toggle), show = p.type === 'password'; p.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', show); });
  $('forgot').onclick = async e => { e.preventDefault(); const em = $('email').value.trim(); if (!em) return $('msg').textContent = 'Enter your email above first.';
    const { error } = await db.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
    $('msg').textContent = error ? error.message : 'If that email has an account, a reset link is on its way.'; };
  $('rgForm').onsubmit = async e => { e.preventDefault(); const m = t => $('rgMsg').textContent = t, p = $('rgPw').value;
    if (!$('rgName').value.trim()) return m('Please enter your name.');
    if (p.length < 10) return m('Please choose a password with at least 10 characters.');
    if (p !== $('rgPw2').value) return m('The two passwords don’t match.');
    const bad = window.dobProblem($('rgDob').value); if (bad) return m(bad);
    if (!$('agree').checked) return m('Please accept the privacy notice to continue.');
    const { error } = await db.auth.signUp({ email: $('rgEmail').value.trim(), password: p, options: { data: { full_name: $('rgName').value.trim(), consent_at: new Date().toISOString(), adult_confirmed: true, dob: $('rgDob').value } } });
    m(error ? error.message : 'Account created. Check your email to confirm it, then log in.'); };
  let first = '';
  function greet() { const h = new Date().getHours(); $('greet').textContent = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '');
    $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); $('schedDate').textContent = 'Today · ' + new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }); }
  db.auth.onAuthStateChange((ev, s) => { session = !!s; $('nav').hidden = !session; $('loginLink').hidden = session;
    if (ev === 'PASSWORD_RECOVERY') { const p = prompt('Choose a new password (10+ characters)'); if (p && p.length >= 10) db.auth.updateUser({ password: p }).then(r => alert(r.error ? r.error.message : 'Password updated.')); }
    if (session) { userKey = (s.user && (s.user.id || s.user.email)) || 'user'; const n = ((s.user || {}).user_metadata || {}).full_name; first = n ? n.split(' ')[0] : ''; greet();
      if (!APP.includes(cur)) go(want || 'home', { replace: true }); want = null; loadSym(); } else go(['login', 'register'].includes(cur) ? cur : 'landing', { replace: true }); });
  greet();

  // ---------- Doses: one medicine row per scheduled time; every dose has its own state ----------
  document.addEventListener('mm:data', e => { data = e.detail; render(); });
  const snz = id => (window.MMRem && MMRem.snoozeUntil(id)) || 0;
  const stOf = m => doseState(m, data.taken.has(m.id));
  const infoOf = n => window.MMLookup ? window.MMLookup(n) : null, usesFor = n => { const r = infoOf(n); return r ? r.e.u : ''; };
  const allDone = () => data.meds.length > 0 && data.meds.every(m => data.taken.has(m.id));
  const ckey = p => `mm_${p}:${userKey}:${today()}`, lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, lsDel = k => { try { localStorage.removeItem(k); } catch (e) {} };
  async function toggle(d) {
    const was = data.taken.has(d.id), willFinish = !was && data.meds.every(m => m.id === d.id || data.taken.has(m.id));
    const err = await setTaken(d.id, !was); if (err) return toast(err.message);
    if (willFinish && !lsGet(ckey('done'))) lsSet(ckey('pend'), '1');          // genuine completion, not yet celebrated today
    await load(); if (!was) toast(`${d.name} at ${fmt(d.time)} marked as taken.`);
    if (willFinish && lsGet(ckey('pend'))) { if (cur === 'home') celebrateIfPending(); else toast('All of today’s doses are done. Well done!', { label: 'See summary', fn: () => go('home') }); }
  }
  function celebrateIfPending() {                         // plays at most once per user per day; refresh / back button / revisits never replay it
    if (cur !== 'home' || !allDone() || !lsGet(ckey('pend')) || lsGet(ckey('done'))) return;
    lsSet(ckey('done'), '1'); lsDel(ckey('pend')); const card = $('sumCard'), box = card.querySelector('.confetti'); box.replaceChildren(); card.classList.add('play');
    for (let i = 0; i < 26; i++) { const p = mk('i'); p.style.left = Math.random() * 100 + '%'; p.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); p.style.animationDelay = Math.random() * 1 + 's'; p.style.background = ['#00D4B1', '#3B82F6', '#8B5CF6', '#F59E0B'][i % 4]; box.append(p); }
    setTimeout(() => { box.replaceChildren(); card.classList.remove('play'); }, 5200);
  }
  function adherence() {                                  // taken / expected over 7 days; doses still upcoming today and medicines added later are not counted
    const got = new Set((data.hist || []).map(r => r.medicine_id + '|' + r.day)), t = today(); let exp = 0, tk = 0;
    for (let i = 0; i < 7; i++) { const d = daysAgo(i); data.meds.forEach(m => { if (m.created_at && new Date(m.created_at).toLocaleDateString('en-CA') > d) return;
      if (d === t && stOf(m) === 'up') return; exp++; if (got.has(m.id + '|' + d)) tk++; }); }
    return exp ? Math.round(tk / exp * 100) : null;
  }
  const groups = () => { const g = {}; data.meds.forEach(m => { const k = m.name + '|' + (m.dose || ''); (g[k] = g[k] || { m, ds: [] }).ds.push(m); }); return Object.values(g).map(x => (x.ds.sort((a, b) => a.time.localeCompare(b.time)), x)); };
  const medIcon = () => { const s = mk('span', 'chip-i'); s.append(ic('pill')); return s; };
  const tick = m => { const b = mk('button', 'ib ok'); b.append(ic('check')); b.dataset.tip = 'Mark as taken'; b.setAttribute('aria-label', `Mark ${m.name} at ${fmt(m.time)} as taken`); b.onclick = () => toggle(m); return b; };
  function doseBadge(m) { const s = stOf(m), u = s === 'taken' ? 0 : snz(m.id); return u > Date.now() ? badge('snz', 'Snoozed to ' + new Date(u).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : badge(s); }
  function tlItem(m) {
    const s = stOf(m), li = mk('li', 's-' + s), pu = m.purpose || usesFor(m.name);
    li.append(mk('div', 'tt', fmt(m.time))); const tn = mk('div', 'tn'), dot = mk('span', 'dot'); if (s === 'taken') dot.append(ic('check')); tn.append(dot); li.append(tn);
    const c = mk('div', 'tc'), tx = mk('div', 'tx'), b = mk('b', '', m.name + ' '); b.append(doseBadge(m)); tx.append(b, mk('small', 'mu', m.dose || ''));
    if (pu) { const w = mk('div', 'why'); w.append(ic('info'), mk('span', '', pu)); tx.append(w); }
    const a = mk('div', 'acts'); c.append(medIcon(), tx, a);
    if (s === 'taken') a.append(ib('undo', 'Undo', '', () => toggle(m)));
    else { const t = mk('button', 'solid'); t.append(ic('check'), document.createTextNode(s === 'missed' ? 'Take now' : 'Mark as taken')); t.setAttribute('aria-label', `${s === 'missed' ? 'Take now' : 'Mark as taken'}: ${m.name} at ${fmt(m.time)}`); t.onclick = () => (window.MMRem ? MMRem.take(m) : toggle(m));
      a.append(ib('snooze', 'Remind me later', '', () => window.MMRem && MMRem.snoozeMenu(m)), t); }
    li.append(c); return li;
  }
  function render() {
    const meds = data.meds, c = k => meds.filter(m => stOf(m) === k).length, total = meds.length, done = c('taken'), missed = c('missed'), due = c('due'), left = c('up') + due, pct = total ? Math.round(done / total * 100) : 0;
    $('o1').textContent = left; $('o2').textContent = due; $('o3').textContent = done; $('o4').textContent = missed; const ad = adherence(); $('o5').textContent = ad == null ? '–' : ad + '%';
    $('s1').textContent = total; $('s2').textContent = done; $('s3').textContent = missed;
    $('ring').style.setProperty('--p', pct); $('ringTxt').textContent = pct + '%'; $('ringLbl').textContent = total ? `${done} of ${total} doses taken today` : 'No doses scheduled';
    const finished = allDone(), card = $('sumCard'); card.classList.toggle('done', finished); $('pgFill').style.width = pct + '%';
    $('sumH').textContent = finished ? 'All done for today!' : 'Today’s summary'; $('sumIcon').replaceChildren(ic(finished ? 'sparkles' : 'list'));
    $('sum').textContent = !total ? 'Nothing is scheduled today. Add a medicine to get started.' : finished ? `Well done! You took all ${total} dose${total > 1 ? 's' : ''} today (${pct}% adherence). You’re taking great care of yourself.` : `${done} taken, ${left} still to come, ${missed} missed.`;
    if (!finished) lsDel(ckey('pend'));
    // dashboard: up next
    const up = $('upList'); up.replaceChildren(); let nxt = meds.filter(m => ['due', 'up'].includes(stOf(m)));
    if (!nxt.length) nxt = meds.filter(m => stOf(m) === 'missed');
    nxt.slice(0, 4).forEach(m => { const li = mk('li'), tx = mk('div', 'tx'), b = mk('b', '', m.name + ' '); b.append(doseBadge(m)); tx.append(b, mk('small', '', `${m.dose || ''} · ${fmt(m.time)}`)); li.append(medIcon(), tx, tick(m)); up.append(li); });
    if (!up.children.length) up.append(mk('li', 'empty', total ? 'No more doses today.' : 'Add a medicine to get started.'));
    // schedule timeline (chronological, one entry per dose) + missed doses
    const tl = $('tl'); tl.replaceChildren(); [...meds].sort((a, b) => a.time.localeCompare(b.time)).forEach(m => tl.append(tlItem(m)));
    if (!meds.length) tl.append(mk('li', 'empty', 'No medicines yet. Add one on the Medicines page.'));
    const ml = $('missList'); ml.replaceChildren(); const ms = meds.filter(m => stOf(m) === 'missed'); $('missBox').hidden = !ms.length;
    ms.forEach(m => { const d = mk('div', 'mm'), t = mk('div'); t.append(mk('b', '', `${m.name} · ${fmt(m.time)}`), mk('p', '', m.if_missed || 'Ask your doctor or pharmacist what to do about this dose. Never double up unless they tell you to.')); d.append(medIcon(), t); ml.append(d); });
    // dashboard: medicines preview
    const dm = $('dmeds'); dm.replaceChildren(); groups().slice(0, 8).forEach(g => { const p = mk('span', 'pmc'); p.append(ic('pill'), mk('b', '', g.m.name), mk('span', 'mu', g.m.dose || '')); dm.append(p); });
    if (!dm.children.length) dm.append(mk('span', 'mu', 'No medicines yet.'));
    medCards(); celebrateIfPending();
  }

  // ---------- Medicine cards ----------
  function medCards() {
    const box = $('medGrid'); box.replaceChildren(); const gs = groups();
    if (!gs.length) box.append(mk('p', 'mu', 'No medicines yet. Use “Add medicine” or “Scan prescription”.'));
    gs.forEach(g => { const m = g.m, a = mk('article', 'mc'), top = mk('div', 'top2'), tx = mk('div', 'tx'), pu = m.purpose || usesFor(m.name);
      tx.append(mk('h3', '', m.name)); if (pu) tx.append(mk('p', 'pu', pu));
      const acts = mk('div', 'acts'); acts.append(ib('eye', 'Details', '', () => openDrawer(g)), ib('pencil', 'Edit', '', () => { openDrawer(g); editDrawer(g); }),
        ib('trash', 'Delete', 'bad', async () => { if (confirm('Remove ' + m.name + ' and all its doses?')) { await db.from('medicines').delete().in('id', g.ds.map(d => d.id)); load(); } }));
      top.append(medIcon(), tx, acts); a.append(top);
      const tg = mk('div', 'tags'); if (m.dose) tg.append(mk('span', 'tag', m.dose));
      g.ds.forEach(d => { const t = mk('span', 'tag t'); t.append(ic('clock'), document.createTextNode(d.time.slice(0, 5))); tg.append(t); }); a.append(tg);
      if (m.if_missed) { const f = mk('div', 'ifm'), p = mk('p'); p.append(mk('b', '', 'If missed: '), document.createTextNode(m.if_missed)); f.append(ic('alert'), p); a.append(f); }
      box.append(a); });
  }

  // ---------- Medicine detail drawer (full screen on phones) ----------
  let lastFocus;
  function openDrawer(g, keep) {
    const { m, ds } = g; if (!keep) lastFocus = document.activeElement; const b = $('dBody'); b.replaceChildren(); $('dTitle').textContent = m.name;
    const sec = (h, ...c) => { const s = mk('section'); s.append(mk('h3', '', h)); c.forEach(x => s.append(typeof x === 'string' ? mk('p', '', x) : x)); b.append(s); };
    sec('Prescribed dosage', m.dose || 'Not provided.'); sec('Your schedule', `${ds.length} time${ds.length > 1 ? 's' : ''} a day: ` + ds.map(d => fmt(d.time)).join(', '));
    if (m.purpose) sec('What you use it for', m.purpose); if (m.if_missed) sec('If you miss a dose', m.if_missed);
    const r = infoOf(m.name);
    if (r) { sec('General information (built into MediMind)', r.exact ? `Shown for ${r.e.n}.` : `Shown for ${r.e.n}, matched from what you typed. Please check the spelling.`);
      sec('Used for', r.e.u); sec('Common side effects', r.e.s); sec('Precautions', r.e.p);
      sec('Please note', 'This is a short general summary. It does not replace the leaflet in your medicine box or advice from your doctor or pharmacist.'); }
    else sec('General information', 'MediMind has no built-in information for this medicine yet. Please read the leaflet in the box or ask your pharmacist.');
    sec('Safety', 'Dosage and times above are what you entered from your prescription. Never change them without your doctor.');
    const ed = mk('button', 'solid'); ed.append(ic('pencil'), document.createTextNode('Edit medicine or doses')); ed.onclick = () => editDrawer(g);
    const rm = mk('button', 'alt'); rm.append(ic('trash'), document.createTextNode('Remove this medicine')); rm.onclick = async () => { if (confirm('Remove ' + m.name + ' and all its doses?')) { await db.from('medicines').delete().in('id', ds.map(d => d.id)); closeDrawer(); load(); } };
    const bar = mk('div', 'pills'); bar.append(ed, rm); b.append(bar); $('drawer').hidden = false; $('dClose').focus();
  }
  function editDrawer(g) {                                    // change name, dosage, notes and times when a doctor revises them
    const { m, ds } = g, b = $('dBody'); b.replaceChildren(); $('dTitle').textContent = 'Edit ' + m.name; $('drawer').hidden = false;
    const f = mk('form'), msg = mk('p', 'mu'); f.append(mk('p', 'mu', 'Only change these if your doctor or pharmacist has told you to.'));
    const fld = (label, val, ta) => { const l = mk('label', 'f full', label), i = mk(ta ? 'textarea' : 'input'); i.value = val || ''; l.append(i); f.append(l); return i; };
    const n = fld('Medicine name', m.name), d = fld('Dosage', m.dose), p = fld('What it is used for', m.purpose), im = fld('If you miss a dose', m.if_missed, true);
    const tf = mk('fieldset', 'f full'), rows = []; tf.append(mk('legend', '', 'Dose times'));
    const addRow = (id, val) => { const r = mk('div', 'pwrow'), i = mk('input'), o = { id, i }; i.type = 'time'; i.value = val; i.required = true; i.setAttribute('aria-label', 'Dose time');
      const x = ib('trash', 'Remove this time', 'bad', () => { r.remove(); rows.splice(rows.indexOf(o), 1); }); x.type = 'button'; rows.push(o); r.append(i, x); tf.insertBefore(r, add); };
    const add = mk('button', 'alt'); add.type = 'button'; add.append(ic('plus'), document.createTextNode('Add another time')); add.onclick = () => addRow(null, ''); tf.append(add); ds.forEach(x => addRow(x.id, x.time.slice(0, 5))); f.append(tf);
    const save = mk('button', 'solid', 'Save changes'), cancel = mk('button', 'alt', 'Cancel'); cancel.type = 'button'; cancel.onclick = () => openDrawer(g, true); f.append(save, cancel, msg);
    f.onsubmit = async e => { e.preventDefault(); if (!n.value.trim() || !rows.length) return msg.textContent = 'Please keep a name and at least one dose time.';
      const base = { name: n.value.trim(), dose: d.value.trim(), purpose: p.value.trim(), if_missed: im.value.trim() }, keep = rows.filter(r => r.id), keepIds = keep.map(r => r.id); let err = null;
      for (const r of keep) { const { error } = await db.from('medicines').update({ ...base, time: r.i.value }).eq('id', r.id); err = err || error; }
      const fresh = rows.filter(r => !r.id); if (fresh.length) { const { error } = await db.from('medicines').insert(fresh.map(r => ({ ...base, time: r.i.value }))); err = err || error; }
      const gone = ds.filter(x => !keepIds.includes(x.id)).map(x => x.id); if (gone.length) { const { error } = await db.from('medicines').delete().in('id', gone); err = err || error; }
      if (err) return msg.textContent = err.message; closeDrawer(); load(); };
    b.append(f); n.focus();
  }
  function closeDrawer() { if ($('drawer').hidden) return; $('drawer').hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $('dClose').onclick = $('dScrim').onclick = closeDrawer;

  // ---------- Add medicine / Scan prescription: two clearly separate actions; opening one closes the other ----------
  function syncX() { const rows = Q('#mtimes .trow'); rows.forEach(r => r.querySelector('.ib').hidden = rows.length < 2); }
  function timeRow(val) {
    const r = mk('div', 'trow'), i = mk('input', 'mtime'), x = ib('trash', 'Remove this time', 'bad', () => { r.remove(); syncX(); }); i.type = 'time'; i.value = val || ''; i.setAttribute('aria-label', 'Dose time');
    x.type = 'button'; r.append(i, x); $('mtimes').append(r); syncX(); return i;
  }
  const medDirty = () => [$('mn'), $('md'), $('mp'), $('mi')].some(i => i.value.trim()) || Q('.mtime').some(i => i.value) || Q('.mtime').length > 1;
  function closeMed(ask) { if (ask && medDirty() && !confirm('Discard this medicine? What you typed has not been saved.')) return false; $('medForm').reset(); $('mtimes').replaceChildren(); $('medMsg').textContent = ''; $('addMed').hidden = true; return true; }
  function setScan(open) { $('scanCard').hidden = !open; $('scanToggle').setAttribute('aria-expanded', String(open)); }
  $('addMedBtn').onclick = () => { if ($('addMed').hidden) { setScan(false); $('mtimes').replaceChildren(); timeRow(''); $('addMed').hidden = false; $('mn').focus(); } else closeMed(true); };
  $('scanToggle').onclick = () => { if ($('scanCard').hidden) { if (!$('addMed').hidden && !closeMed(true)) return; setScan(true); $('scanCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } else setScan(false); };
  $('medCancel').onclick = () => closeMed(true);
  $('addTime').onclick = () => timeRow('').focus();
  $('medForm').onsubmit = async e => { e.preventDefault(); const times = [...new Set(Q('.mtime').map(i => i.value).filter(Boolean))];
    if (!times.length) return $('medMsg').textContent = 'Please enter at least one dose time.';
    const rows = times.map(t => ({ name: $('mn').value.trim(), dose: $('md').value.trim(), time: t, purpose: $('mp').value.trim(), if_missed: $('mi').value.trim() }));
    const { error } = await db.from('medicines').insert(rows); if (error) return $('medMsg').textContent = error.message; closeMed(false); load(); };

  // ---------- Accordion: only one section open at a time; tapping an open one closes it ----------
  Q('#accs details.acc').forEach(d => d.addEventListener('toggle', () => { if (d.open) Q('#accs details.acc').forEach(o => { if (o !== d) o.open = false; }); }));

  // ---------- Symptoms: simple log ----------
  const SYMS = [['Headache', 'zap', '#8B5CF6'], ['Cramps', 'waves', '#3B82F6'], ['Fatigue', 'battery', '#F59E0B'], ['Nausea', 'frown', '#10B981'], ['Dizziness', 'rotate', '#0E9F8E'], ['Back pain', 'person', '#F97316'],
    ['Chest pain', 'heart', '#EF4444'], ['Fever', 'thermo', '#EF4444'], ['Shortness of breath', 'wind', '#06B6D4'], ['Joint pain', 'bone', '#8B5CF6'], ['Other', 'more', '#64748B']];
  const SEV = ['Very mild', 'Mild', 'Moderate', 'Strong', 'Severe'], symMeta = n => SYMS.find(s => s[0] === n) || SYMS[SYMS.length - 1], SEVC = ['#10B981', '#84CC16', '#F59E0B', '#F97316', '#EF4444'];
  let selSym = '', selSev = 3;
  SYMS.forEach(([n, i, c]) => { const b = mk('button', 'sy'); b.type = 'button'; b.style.setProperty('--c', c); b.append(ic(i), document.createTextNode(n)); b.setAttribute('aria-pressed', 'false');
    b.onclick = () => { selSym = selSym === n ? '' : n; Q('#sg .sy').forEach(x => x.setAttribute('aria-pressed', String(x === b && !!selSym))); $('syOtherWrap').hidden = selSym !== 'Other'; $('syMsg').textContent = ''; }; $('sg').append(b); });
  [1, 2, 3, 4, 5].forEach(n => { const b = mk('button', '', String(n)); b.type = 'button'; b.setAttribute('aria-label', `${n}, ${SEV[n - 1]}`); b.setAttribute('aria-pressed', String(n === 3)); b.dataset.tip = SEV[n - 1]; b.classList.add('tipb');
    b.onclick = () => { selSev = n; Q('#sev button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('sevTxt').textContent = `${n} – ${SEV[n - 1]}`; }; $('sev').append(b); });
  $('syDate').value = today(); $('syTime').value = new Date().toTimeString().slice(0, 5);
  $('symF').onsubmit = async e => { e.preventDefault(); const sev = selSev, other = selSym === 'Other', nm = other ? $('syOther').value.trim() : selSym, msg = t => $('syMsg').textContent = t;
    if (!selSym) return msg('Please tap a symptom first.'); if (!nm) return msg('Please describe the symptom.');
    const row = { symptom: nm, severity: sev, day: $('syDate').value || today(), at_time: $('syTime').value || null, duration: $('syDur').value || null, note: $('syNote').value.trim() || null };
    let { error } = await db.from('symptom_logs').insert(row), tip = '';
    if (error && /at_time|duration|schema cache/i.test(error.message)) {            // database not updated yet: keep the details in the note instead
      const extra = [row.at_time && 'Time ' + row.at_time, row.duration && 'Lasted ' + row.duration].filter(Boolean).join(', ');
      ({ error } = await db.from('symptom_logs').insert({ symptom: nm, severity: sev, day: row.day, note: [extra, row.note].filter(Boolean).join(' · ') || null })); tip = ' (Run migration_v6.sql to store time and duration in their own columns.)'; }
    if (error) return msg(error.message);
    msg((['Chest pain', 'Shortness of breath'].includes(nm) || sev === 5 ? 'Saved. If this feels serious or sudden, please call your local emergency number.' : 'Saved.') + tip);
    $('syNote').value = ''; $('syOther').value = ''; loadSym(); };
  function fillFilter() { const cu = $('fSym').value, names = [...new Set(sym.map(s => s.symptom))].sort(); $('fSym').replaceChildren(new Option('All symptoms', ''), ...names.map(n => new Option(n, n))); $('fSym').value = names.includes(cu) ? cu : ''; }
  function bars(el) { el.replaceChildren(); for (let i = 6; i >= 0; i--) { const dd = ago(i), n = sym.filter(s => s.day === dd).length, c = mk('div'), bar = mk('i'); bar.style.height = 6 + n * 18 + 'px';
    c.append(bar, mk('small', '', new Date(dd + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2))); el.append(c); } }
  async function loadSym() {
    const { data: d } = await db.from('symptom_logs').select('*').order('logged_at', { ascending: false }); sym = d || [];
    const w = sym.filter(s => s.day >= ago(6)); $('y1').textContent = w.length; $('y2').textContent = w.length ? (w.reduce((x, s) => x + s.severity, 0) / w.length).toFixed(1) : '–';
    fillFilter(); hist(); bars($('pulse')); bars($('dpulse'));
    const ds = $('dsym'); ds.replaceChildren(); sym.slice(0, 3).forEach(s => ds.append(symRow(s, true))); if (!sym.length) ds.append(mk('li', 'empty', 'No symptoms logged yet.'));
  }
  function symRow(s, mini) {
    const [, icon, col] = symMeta(s.symptom), li = mk(mini ? 'li' : 'div', mini ? '' : 'hi'), chip = mk('span', 'chip-i'); chip.style.cssText = `background:${col}22;color:${col}`; chip.append(ic(icon));
    const tx = mk('div', 'tx'), dots = mk('span', 'dots'); dots.style.setProperty('--c', SEVC[s.severity - 1]); dots.setAttribute('aria-label', `Severity ${s.severity} of 5`); for (let k = 1; k <= 5; k++) dots.append(mk('i', k <= s.severity ? 'on' : ''));
    const b = mk('b', '', s.symptom + ' '); b.append(dots); tx.append(b, mk('small', '', [new Date(s.day + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), s.at_time, s.duration].filter(Boolean).join(' · '))); if (!mini && s.note) tx.append(mk('small', 'mu', s.note));
    li.append(chip, tx); if (!mini) li.append(ib('trash', 'Delete entry', 'bad', async () => { if (confirm('Delete this entry?')) { await db.from('symptom_logs').delete().eq('id', s.id); loadSym(); } })); return li;
  }
  function hist() {
    const fd = $('fDate').value, fs = $('fSym').value, box = $('symList'); box.replaceChildren(); const rows = sym.filter(s => (!fd || s.day === fd) && (!fs || s.symptom === fs));
    if (!rows.length) return void box.append(mk('p', 'mu', 'No symptoms recorded for this filter.'));
    rows.slice(0, 100).forEach(s => box.append(symRow(s)));
  }
  $('fDate').onchange = $('fSym').onchange = hist;
  $('fClear').onclick = () => { $('fDate').value = ''; $('fSym').value = ''; hist(); };

  window.MMApp = { data: () => data, stOf, fmt, toggle, go, toast, ask, icon: ic, today, userKey: () => userKey, view: () => cur };
  go(['landing', 'login', 'register'].includes(start) ? start : 'landing', { replace: true });
})();
