// Views, landing pond, dashboard, timeline, medicines and symptom tracker. Data comes from app.js through the 'mm:data' event.
(function () {
  const $ = id => document.getElementById(id), Q = s => [...document.querySelectorAll(s)];
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const APP = ['home', 'schedule', 'medicines', 'symptoms', 'health', 'settings'];
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  let session = false, cur = 'landing', data = { meds: [], taken: new Set() }, sym = [], filt = 'attn', hub = 'sym';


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
      const done = v => { document.removeEventListener('keydown', esc); if (reducedMotion()) w.remove(); else { w.classList.add('out'); setTimeout(() => w.remove(), 180); } if (prev && prev.focus) prev.focus(); res(v); }, esc = e => { if (e.key === 'Escape') done(null); };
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
    cur = v; const page = v === 'login' || v === 'register' ? 'landing' : v;   // log in / sign up open on top of the first page
    Q('[data-v]').forEach(e => e.hidden = e.dataset.v !== page);
    Q('#nav button').forEach(b => { const on = b.dataset.go === v; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    if (!o.pop) { const same = history.state && history.state.v === v; history[o.replace || same ? 'replaceState' : 'pushState']({ v }, '', '#' + v); scrollTo(0, 0); }
    else if (page === 'landing' && v !== 'landing') scrollTo(0, 0);
    if (v === 'home') { greet(); celebrateIfPending(); }
    window.dispatchEvent(new CustomEvent('mm:view', { detail: v }));
  }
  // Keyboard and screen-reader users: "Skip to main content", and the new page's heading gets focus after each screen change.
  const headOf = () => document.querySelector('.hero.open [data-f]:not([hidden]) h2') || document.querySelector('[data-v]:not([hidden]) h1, #app:not([hidden]) [data-v]:not([hidden]) h1');
  const focusHead = (scroll) => { const h = headOf(); if (!h) return; h.tabIndex = -1; h.focus({ preventScroll: !scroll }); };
  $('skip').onclick = e => { e.preventDefault(); focusHead(true); };
  window.addEventListener('mm:view', e => { if (!first_view) focusHead(false); first_view = false; }); let first_view = true;
  addEventListener('popstate', e => go((e.state && e.state.v) || location.hash.slice(1) || 'landing', { pop: true }));
  document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); } });
  $('enter').onclick = $('enter2').onclick = () => go(session ? 'home' : 'register');
  $('scrollDown').onclick = () => $('problems').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });

  // ---------- Display menu (header) and the same controls inside Settings ----------
  const dBtn = $('dispBtn'), dMenu = $('dispMenu');
  $('appearBox').append(...[...dMenu.children].map(c => c.cloneNode(true)));
  const closeMenu = () => { dMenu.hidden = true; dBtn.setAttribute('aria-expanded', 'false'); };
  const syncMenu = () => Q('button[data-k]').forEach(b => b.setAttribute('aria-pressed', String($(b.dataset.k).value === b.dataset.val)));
  dBtn.onclick = e => { e.stopPropagation(); dMenu.hidden = !dMenu.hidden; dBtn.setAttribute('aria-expanded', String(!dMenu.hidden)); syncMenu(); };
  document.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { const s = $(b.dataset.k); s.value = b.dataset.val; s.dispatchEvent(new Event('change')); syncMenu(); if (dMenu.contains(b)) { closeMenu(); dBtn.focus(); } return; }
    if (!dMenu.hidden && !dMenu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); closeDrawer(); } });
  syncMenu(); document.addEventListener('mm:applied', syncMenu);

  // ---------- Accounts ----------
  Q('[data-toggle]').forEach(b => b.onclick = () => { const p = $(b.dataset.toggle), show = p.type === 'password'; p.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', show); });
  $('forgot').onclick = async e => { e.preventDefault(); const em = cleanEmail($('email').value); if (!em) return $('msg').textContent = 'Enter your email above first.';
    const { error } = await db.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
    $('msg').textContent = error ? friendly(error) : 'If that email has an account, a reset link is on its way.'; };
  $('rgForm').onsubmit = async e => { e.preventDefault(); const m = t => $('rgMsg').textContent = t, p = $('rgPw').value;
    if (!$('rgName').value.trim()) return m('Please enter your name.');
    if (p.length < 10) return m('Please choose a password with at least 10 characters.');
    if (p !== $('rgPw2').value) return m('The two passwords don’t match.');
    const bad = window.dobProblem($('rgDob').value); if (bad) return m(bad);
    if (!$('agree').checked) return m('Please accept the privacy notice to continue.');
    const { error } = await db.auth.signUp({ email: cleanEmail($('rgEmail').value), password: p, options: { data: { full_name: $('rgName').value.trim(), consent_at: new Date().toISOString(), adult_confirmed: true, dob: $('rgDob').value } } });
    m(error ? friendly(error) : 'Account created. Check your email to confirm it, then log in.'); };
  let first = '';
  function greet() { const h = new Date().getHours(); $('greet').textContent = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '');
    $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); $('schedDate').textContent = 'Today · ' + new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }); }
  db.auth.onAuthStateChange((ev, s) => { session = !!s; $('nav').hidden = !session; $('loginLink').hidden = session;
    document.querySelector('.dispwrap').hidden = session; $('sos').hidden = !session; if (session) dMenu.hidden = true;   // signed out: Display + Log in. Signed in: the menu (with Settings) + Emergency + Log out.
    if (ev === 'PASSWORD_RECOVERY') { const p = prompt('Choose a new password (10+ characters)'); if (p && p.length >= 10) db.auth.updateUser({ password: p }).then(r => alert(r.error ? friendly(r.error) : 'Password updated.')); }
    if (session) { userKey = (s.user && (s.user.id || s.user.email)) || 'user'; const n = ((s.user || {}).user_metadata || {}).full_name; first = n ? n.split(' ')[0] : ''; greet();
      if (!APP.includes(cur)) go(want || 'home', { replace: true }); want = null; loadSym(); } else go(['login', 'register'].includes(cur) ? cur : 'landing', { replace: true }); });
  greet();

  // ---------- Doses: one medicine row per scheduled time; every dose has its own state ----------
  document.addEventListener('mm:data', e => { data = e.detail; Q('.rf-opt').forEach(x => x.hidden = rfReady === false); render(); });
  const snz = id => (window.MMRem && MMRem.snoozeUntil(id)) || 0;
  const stOf = m => doseState(m, data.taken.has(m.id));
  const infoOf = n => window.MMLookup ? window.MMLookup(n) : null, usesFor = n => { const r = infoOf(n); return r ? r.e.u : ''; };
  const allDone = () => data.meds.length > 0 && data.meds.every(m => data.taken.has(m.id));
  const ckey = p => `mm_${p}:${userKey}:${today()}`, lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, lsDel = k => { try { localStorage.removeItem(k); } catch (e) {} };
  async function toggle(d) {
    const was = data.taken.has(d.id), willFinish = !was && data.meds.every(m => m.id === d.id || data.taken.has(m.id));
    const err = await setTaken(d.id, !was); if (err) return toast(friendly(err));
    if (d.stock != null && setTaken.queued) queueStockLater(d, was);
    else if (d.stock != null) {                                                    // pills in stock go down by one dose; Undo gives them back
      const ids = data.meds.filter(x => x.name === d.name && (x.dose || '') === (d.dose || '')).map(x => x.id), n = Math.max(0, d.stock + (was ? 1 : -1) * (d.pills_per_dose || 1));
      await db.from('medicines').update({ stock: n }).in('id', ids); }
    if (willFinish && !lsGet(ckey('done'))) lsSet(ckey('pend'), '1');          // genuine completion, not yet celebrated today
    await load(); if (setTaken.queued) toast('Saved on this device. It will sync when you are back online.'); else if (!was) toast(`${d.name} at ${fmt(d.time)} marked as taken.`);
    if (willFinish && lsGet(ckey('pend'))) { if (cur === 'home') celebrateIfPending(); else toast('All of today’s doses are complete. Well done!', { label: 'See summary', fn: () => go('home') }); }
  }
  function queueStockLater(d, was) {                                        // offline: the pill count changes when the dose syncs
    const ids = data.meds.filter(x => x.name === d.name && (x.dose || '') === (d.dose || '')).map(x => x.id); MMOffline.queueStock(ids, (was ? 1 : -1) * (d.pills_per_dose || 1)); }
  function celebrateIfPending() {                         // plays at most once per user per day; refresh / back button / revisits never replay it
    if (cur !== 'home' || !allDone() || !lsGet(ckey('pend')) || lsGet(ckey('done'))) return;
    lsSet(ckey('done'), '1'); lsDel(ckey('pend')); const card = $('sumCard'), box = card.querySelector('.confetti'); box.replaceChildren(); card.classList.add('play');
    for (let i = 0; i < (reducedMotion() ? 0 : 26); i++) { const p = mk('i'); p.style.left = Math.random() * 100 + '%'; p.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); p.style.animationDelay = Math.random() * 1 + 's'; p.style.background = ['#B4C6DE', 'var(--up)', 'var(--vio)', 'var(--due)'][i % 4]; box.append(p); }
    setTimeout(() => { box.replaceChildren(); card.classList.remove('play'); }, 5200);
  }
  function adherence() {                                  // taken / expected over 7 days; doses still upcoming today and medicines added later are not counted
    const got = new Set((data.hist || []).map(r => r.medicine_id + '|' + r.day)), t = today(); let exp = 0, tk = 0;
    for (let i = 0; i < 7; i++) { const d = daysAgo(i); [...data.meds, ...(data.later || [])].forEach(m => { if (!MMCore.due(m, d)) return; if (m.created_at && new Date(m.created_at).toLocaleDateString('en-CA') > d) return;
      if (d === t && stOf(m) === 'up') return; exp++; if (got.has(m.id + '|' + d)) tk++; }); }
    return exp ? Math.round(tk / exp * 100) : null;
  }
  const groups = (list = data.meds) => { const g = {}; list.forEach(m => { const k = m.name + '|' + (m.dose || ''); (g[k] = g[k] || { m, ds: [] }).ds.push(m); }); return Object.values(g).map(x => (x.ds.sort((a, b) => a.time.localeCompare(b.time)), x)); };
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
    const dm = $('dmeds'); dm.replaceChildren(); groups([...data.meds, ...(data.later || [])]).slice(0, 8).forEach(g => { const p = mk('span', 'pmc'); p.append(ic('pill'), mk('b', '', g.m.name), mk('span', 'mu', g.m.dose || '')); dm.append(p); });
    if (!dm.children.length) dm.append(mk('span', 'mu', 'No medicines yet.'));
    medCards(); celebrateIfPending();
  }

  // ---------- Medicine cards ----------
  function medCards() {
    const box = $('medGrid'); box.replaceChildren(); const gs = groups([...data.meds, ...(data.later || [])]);
    if (!gs.length) box.append(mk('p', 'mu', 'No medicines yet. Use “Add medicine” or “Scan prescription”.'));
    gs.forEach(g => { const m = g.m, a = mk('article', 'mc'), top = mk('div', 'top2'), tx = mk('div', 'tx'), pu = m.purpose || usesFor(m.name);
      tx.append(mk('h3', '', m.name)); if (pu) tx.append(mk('p', 'pu', pu));
      const acts = mk('div', 'acts'); acts.append(ib('eye', 'Details', '', () => openDrawer(g)), ib('pencil', 'Edit', '', () => { openDrawer(g); editDrawer(g); }),
        ib('trash', 'Delete', 'bad', async () => { if (confirm('Remove ' + m.name + ' and all its doses?')) { await db.from('medicines').delete().in('id', g.ds.map(d => d.id)); load(); } }));
      top.append(medIcon(), tx, acts); a.append(top);
      const tg = mk('div', 'tags'); if (m.dose) tg.append(mk('span', 'tag', m.dose));
      if (m.repeat_unit) tg.append(mk('span', 'tag', MMCore.label(m) + ' · next ' + MMRefill.dayFmt(MMCore.next(m, today(), 1)[0])));
      g.ds.forEach(d => { const t = mk('span', 'tag t'); t.append(ic('clock'), document.createTextNode(d.time.slice(0, 5))); tg.append(t); }); a.append(tg);
      const ri = MMRefill.info(g, today(), data.taken);                                // course progress and pills left
      if (ri.end) { const t = mk('span', 'tag'); t.append(ic('calendar'), document.createTextNode(ri.courseLeft === 1 ? 'Last day of course' : `Day ${ri.day} of ${m.course_days}`)); tg.append(t); }
      if (ri.tracked) { const t = mk('span', 'tag' + (ri.due ? ' lowt' : '')); t.append(ic('pill'), document.createTextNode(`${m.stock} pill${m.stock === 1 ? '' : 's'} · ${MMRefill.tagText(ri)}`)); tg.append(t); }
      if (m.if_missed) { const f = mk('div', 'ifm'), p = mk('p'); p.append(mk('b', '', 'If missed: '), document.createTextNode(m.if_missed)); f.append(ic('alert'), p); a.append(f); }
      box.append(a); });
    endedList();
  }
  function endedList() {                                                              // courses that reached their last day
    const el = $('endedList'), by = {}; (data.ended || []).forEach(m => { const k = MMRefill.key(m); (by[k] = by[k] || { m, ds: [] }).ds.push(m); });
    const gs = Object.values(by); $('endedBox').hidden = !gs.length; el.replaceChildren();
    gs.forEach(g => { const m = g.m, r = mk('div', 'mm'), t = mk('div'), a = mk('div', 'acts'); t.append(mk('b', '', m.name + (m.dose ? ' · ' + m.dose : '')), mk('p', '', `Finished ${MMRefill.dayFmt(addDays(m.start_date, m.course_days - 1))} after ${m.course_days} days.`));
      const again = mk('button', 'alt', 'Start again'); again.onclick = async () => { if (await MMRefill.save(g, { start_date: today() })) { toast(`${m.name} restarted for ${m.course_days} days.`); load(); } };
      a.append(again, ib('trash', 'Remove', 'bad', async () => { if (confirm('Remove ' + m.name + ' and its history?')) { await db.from('medicines').delete().in('id', g.ds.map(d => d.id)); load(); } }));
      r.append(medIcon(), t, a); el.append(r); });
  }

  // ---------- Medicine detail drawer (full screen on phones) ----------
  let lastFocus;
  function openDrawer(g, keep) {
    const { m, ds } = g; if (!keep) lastFocus = document.activeElement; const b = $('dBody'); b.replaceChildren(); $('dTitle').textContent = m.name;
    const sec = (h, ...c) => { const s = mk('section'); s.append(mk('h3', '', h)); c.forEach(x => s.append(typeof x === 'string' ? mk('p', '', x) : x)); b.append(s); };
    sec('Prescribed dosage', m.dose || 'Not provided.'); sec('Your schedule', `${ds.length} time${ds.length > 1 ? 's' : ''} a day: ` + ds.map(d => fmt(d.time)).join(', '));
    const ri = MMRefill.info(g, today(), data.taken);
    if (ri.end || ri.tracked) sec('Course and supply', [ri.end && (ri.courseLeft === 1 ? 'Last day of your course.' : `Day ${ri.day} of ${m.course_days}. Reminders stop after ${MMRefill.dayFmt(ri.end)}.`),
      ri.tracked && `${m.stock} pill${m.stock === 1 ? '' : 's'} left (${MMRefill.tagText(ri)}). Each “Taken” uses ${m.pills_per_dose || 1}.`].filter(Boolean).join(' '));
    if (m.purpose) sec('What you use it for', m.purpose); if (m.if_missed) sec('If you miss a dose', m.if_missed);
    const r = infoOf(m.name);
    if (r) { sec('General information (built into MediMind)', r.exact ? `Shown for ${r.e.n}.` : `Shown for ${r.e.n}, matched from what you typed. Please check the spelling.`);
      sec('Used for', r.e.u); sec('Common side effects', r.e.s); sec('Precautions', r.e.p);
      sec('Please note', 'This is a short general summary. It does not replace the leaflet in your medicine box or advice from your doctor or pharmacist.'); }
    else sec('General information', 'MediMind has no built-in information for this medicine yet. Please read the leaflet in the box or ask your pharmacist.');
    sec('Safety', 'Dosage and times above are what you entered from your prescription. Never change them without your doctor.');
    const ed = mk('button', 'solid'); ed.append(ic('pencil'), document.createTextNode('Edit medicine or doses')); ed.onclick = () => editDrawer(g);
    const rm = mk('button', 'alt'); rm.append(ic('trash'), document.createTextNode('Remove this medicine')); rm.onclick = async () => { if (confirm('Remove ' + m.name + ' and all its doses?')) { await db.from('medicines').delete().in('id', ds.map(d => d.id)); closeDrawer(); load(); } };
    const bar = mk('div', 'pills'); bar.append(ed, rm); b.append(bar); $('drawer').classList.remove('out'); $('drawer').hidden = false; $('dClose').focus();
  }
  function editDrawer(g) {                                    // change name, dosage, notes and times when a doctor revises them
    const { m, ds } = g, b = $('dBody'); b.replaceChildren(); $('dTitle').textContent = 'Edit ' + m.name; $('drawer').classList.remove('out'); $('drawer').hidden = false;
    const f = mk('form'), msg = mk('p', 'mu'); f.append(mk('p', 'mu', 'Only change these if your doctor or pharmacist has told you to.'));
    const fld = (label, val, ta) => { const l = mk('label', 'f full', label), i = mk(ta ? 'textarea' : 'input'); i.value = val || ''; l.append(i); f.append(l); return i; };
    const n = fld('Medicine name', m.name), d = fld('Dosage', m.dose), p = fld('What it is used for', m.purpose), im = fld('If you miss a dose', m.if_missed, true);
    const num = (label, val, lo, ph) => { const l = mk('label', 'f', label), i = mk('input'); i.type = 'number'; i.min = lo; i.inputMode = 'numeric'; i.value = val == null ? '' : val; if (ph) i.placeholder = ph; l.append(i); sp.append(l); return i; };
    const sp = mk('div', 'full'); sp.style.cssText = 'display:flex;flex-wrap:wrap;gap:.8rem'; if (rfReady !== false) f.append(mk('h3', 'full', 'Course and supply'));
    const cdI = num('Prescribed for (days)', m.course_days, 1, 'Empty = ongoing'), skI = num('Pills you have now', m.stock, 0, 'Empty = not tracked'), ppI = num('Pills per dose', m.pills_per_dose || 1, 1), rdI = num('Remind me when this many days are left', m.refill_days || 7, 1);
    if (rfReady !== false) f.append(sp); if (rfReady !== false && m.course_days && m.start_date) f.append(mk('p', 'mu', `Course started ${MMRefill.dayFmt(m.start_date)}. Changing the days keeps that start date.`));
    const tf = mk('fieldset', 'f full'), rows = []; tf.append(mk('legend', '', 'Dose times'));
    const addRow = (id, val) => { const r = mk('div', 'pwrow'), i = mk('input'), o = { id, i }; i.type = 'time'; i.value = val; i.required = true; i.setAttribute('aria-label', 'Dose time');
      const x = ib('trash', 'Remove this time', 'bad', () => { r.remove(); rows.splice(rows.indexOf(o), 1); }); x.type = 'button'; rows.push(o); r.append(i, x); tf.insertBefore(r, add); };
    const fq = mk('div', 'full'), freq = MMFreq(fq, m); f.append(fq);
    const add = mk('button', 'alt'); add.type = 'button'; add.append(ic('plus'), document.createTextNode('Add another time')); add.onclick = () => addRow(null, ''); tf.append(add); ds.forEach(x => addRow(x.id, x.time.slice(0, 5))); f.append(tf);
    const save = mk('button', 'solid', 'Save changes'), cancel = mk('button', 'alt', 'Cancel'); cancel.type = 'button'; cancel.onclick = () => openDrawer(g, true); f.append(save, cancel, msg);
    f.onsubmit = async e => { e.preventDefault(); if (!n.value.trim() || !rows.length) return msg.textContent = 'Please keep a name and at least one dose time.';
      if (n.value.trim() !== m.name && !await allergyOk([n.value.trim()])) return;
      const wh = x => x.value.trim() === '' || (Number.isInteger(+x.value) && +x.value >= +x.min); if (rfReady !== false && ![cdI, skI, ppI, rdI].every(wh)) return msg.textContent = 'Please use whole numbers for days and pills.';
      const had = RF.some(k => m[k] != null && !['pills_per_dose', 'refill_days', 'start_date'].includes(k)), used = rfReady !== false && (cdI.value.trim() || skI.value.trim() || had);
      const rf = used ? { course_days: cdI.value.trim() ? +cdI.value : null, stock: skI.value.trim() ? +skI.value : null, pills_per_dose: +ppI.value || 1, refill_days: +rdI.value || 7,
        start_date: m.start_date || (cdI.value.trim() ? today() : null), ...(skI.value.trim() && +skI.value !== m.stock ? { pack_size: +skI.value, refill_snooze: null } : {}) } : {};
      const rep = freq.read(); if (!rep) return msg.textContent = 'Please choose the days and a start date.';
      const base = { ...(rep.repeat_unit || 'repeat_unit' in m ? rep : {}), name: n.value.trim(), dose: d.value.trim(), purpose: p.value.trim(), if_missed: im.value.trim(), ...rf }, keep = rows.filter(r => r.id), keepIds = keep.map(r => r.id); let err = null;
      for (const r of keep) { const { error } = await db.from('medicines').update({ ...base, time: r.i.value }).eq('id', r.id); err = err || error; }
      const fresh = rows.filter(r => !r.id); if (fresh.length) { const { error } = await db.from('medicines').insert(fresh.map(r => ({ ...base, time: r.i.value }))); err = err || error; }
      const gone = ds.filter(x => !keepIds.includes(x.id)).map(x => x.id); if (gone.length) { const { error } = await db.from('medicines').delete().in('id', gone); err = err || error; }
      if (err) return msg.textContent = /repeat_/.test(err.message) ? 'Frequency can’t be saved yet: run supabase/migration_frequency.sql.' : rfMissing(err) ? 'Course and supply can’t be saved yet: this app’s database still needs a one-time update by whoever set it up.' : friendly(err); closeDrawer(); load(); };
    b.append(f); n.focus();
  }
  let drawT = 0;
  function closeDrawer() {
    const d = $('drawer'); if (d.hidden || d.classList.contains('out')) return; if (lastFocus && lastFocus.focus) lastFocus.focus();
    if (reducedMotion()) { d.hidden = true; return; } d.classList.add('out'); clearTimeout(drawT); drawT = setTimeout(() => { d.hidden = true; d.classList.remove('out'); }, 250);
  }
  $('dClose').onclick = $('dScrim').onclick = closeDrawer;

  // ---------- Add medicine / Scan prescription: two clearly separate actions; opening one closes the other ----------
  function syncX() { const rows = Q('#mtimes .trow'); rows.forEach(r => r.querySelector('.ib').hidden = rows.length < 2); }
  function timeRow(val) {
    const r = mk('div', 'trow'), i = mk('input', 'mtime'), x = ib('trash', 'Remove this time', 'bad', () => { r.remove(); syncX(); }); i.type = 'time'; i.value = val || ''; i.setAttribute('aria-label', 'Dose time');
    x.type = 'button'; r.append(i, x); $('mtimes').append(r); syncX(); return i;
  }
  const medDirty = () => [$('mn'), $('md'), $('mp'), $('mi')].some(i => i.value.trim()) || Q('.mtime').some(i => i.value) || Q('.mtime').length > 1;
  function closeMed(ask) { if (ask && medDirty() && !confirm('Discard this medicine? What you typed has not been saved.')) return false; $('medForm').reset(); $('medForm').querySelector('details.more2').open = false; $('mtimes').replaceChildren(); $('medMsg').textContent = ''; $('addMed').hidden = true; return true; }
  function setScan(open) { $('scanCard').hidden = !open; $('scanToggle').setAttribute('aria-expanded', String(open)); }
  $('addMedBtn').onclick = () => { if ($('addMed').hidden) { setScan(false); addFreq = MMFreq($('freqBox')); $('mtimes').replaceChildren(); timeRow(''); $('addMed').hidden = false; $('mn').focus(); } else closeMed(true); };
  $('scanToggle').onclick = () => { if ($('scanCard').hidden) { if (!$('addMed').hidden && !closeMed(true)) return; setScan(true); $('scanCard').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' }); } else setScan(false); };
  let addFreq;
  $('medCancel').onclick = () => closeMed(true);
  $('addTime').onclick = () => timeRow('').focus();
  $('medForm').onsubmit = async e => { e.preventDefault(); const times = [...new Set(Q('.mtime').map(i => i.value).filter(Boolean))];
    if (!times.length) return $('medMsg').textContent = 'Please enter at least one dose time.';
    if (!await allergyOk([$('mn').value.trim()])) return;
    const cd = $('mcd').value.trim(), sk = $('ms').value.trim(), bad = (v, lo) => v !== '' && !(Number.isInteger(+v) && +v >= lo);
    if (bad(cd, 1) || bad(sk, 0) || bad($('mpp').value, 1) || bad($('mrd').value, 1)) return $('medMsg').textContent = 'Please use whole numbers for days and pills.';
    const rf = cd || sk ? { pills_per_dose: +$('mpp').value || 1, refill_days: +$('mrd').value || 7, ...(cd && { course_days: +cd, start_date: today() }), ...(sk && { stock: +sk, pack_size: +sk }) } : {};
    const rep = addFreq.read(); if (!rep) return $('medMsg').textContent = 'Please choose the days and a start date.';
    const rows = times.map(t => ({ ...(rep.repeat_unit ? rep : {}), name: $('mn').value.trim(), dose: $('md').value.trim(), time: t, purpose: $('mp').value.trim(), if_missed: $('mi').value.trim(), ...rf }));
    let { error } = await db.from('medicines').insert(rows), tip = '';
    if (error && /repeat_/.test(error.message)) return $('medMsg').textContent = 'Frequency can’t be saved yet: run supabase/migration_frequency.sql.';
    if (error && rfMissing(error) && Object.keys(rf).length) { ({ error } = await db.from('medicines').insert(rows.map(noRf))); tip = 'Medicine saved. Course and supply can’t be saved yet: the app’s database needs a one-time update.'; }
    if (error) return $('medMsg').textContent = friendly(error); closeMed(false); load(); if (tip) toast(tip); };

  // ---------- Accordion: only one section open at a time; tapping an open one closes it ----------
  // Smooth open/close: the box grows or shrinks to its content with one easing curve. Opening one closes the others at the same moment.
  function slide(d, opening) {
    if (d._a) { d._a.onfinish = null; d._a.cancel(); d._done(); }                   // a new tap during an animation settles it first
    if (d.open === opening) return;
    if (reducedMotion()) { d.open = opening; return; }
    const from = d.offsetHeight; let to;
    if (opening) { d.open = true; to = d.offsetHeight; } else { d.open = false; to = d.offsetHeight; d.open = true; d.dataset.closing = '1'; }
    d.style.overflow = 'hidden';
    const a = d._a = d.animate({ height: [from + 'px', to + 'px'] }, { duration: opening ? 420 : 340, easing: 'cubic-bezier(.22,1,.36,1)' });
    d._done = () => { d._a = null; d._done = null; d.style.overflow = ''; delete d.dataset.closing; if (!opening) d.open = false; }; a.onfinish = d._done;
    return a;
  }
  Q('details.acc, details.more2').forEach(d => d.querySelector('summary').addEventListener('click', e => {
    e.preventDefault(); const opening = !d.open || !!d.dataset.closing;
    if (opening && d.matches('#accs details.acc')) Q('#accs details.acc').forEach(o => { if (o !== d && o.open) slide(o, false); });
    const a = slide(d, opening);
    if (opening) { const sm = d.querySelector('summary'), go = () => { const t = sm.getBoundingClientRect().top; if (t < 72) scrollBy({ top: t - 84, behavior: reducedMotion() ? 'auto' : 'smooth' }); }; a ? a.addEventListener('finish', go) : go(); }
  }));

  // ---------- Symptoms: simple log ----------
  const SYMS = [['Headache', 'zap', 'var(--vio)'], ['Cramps', 'waves', 'var(--up)'], ['Fatigue', 'battery', 'var(--due)'], ['Nausea', 'frown', 'var(--ok)'], ['Dizziness', 'rotate', 'var(--teal)'], ['Back pain', 'person', '#6C9DDD'],
    ['Chest pain', 'heart', 'var(--bad)'], ['Fever', 'thermo', 'var(--bad)'], ['Shortness of breath', 'wind', 'var(--up)'], ['Joint pain', 'bone', 'var(--vio)'], ['Other', 'more', 'var(--mu)']];
  const SEV = ['Very mild', 'Mild', 'Moderate', 'Strong', 'Severe'], symMeta = n => SYMS.find(s => s[0] === n) || SYMS[SYMS.length - 1], SEVC = [1, 2, 3, 4, 5].map(n => `var(--sev${n})`);
  let selSym = '', selSev = 3;
  // Safety nudge: a calm banner with a call button for chest pain, shortness of breath or severity 5.
  // The number follows the device region; set MM_CONFIG.EMERGENCY_NUMBER in config.js to force one.
  const EMG = { US: '911', CA: '911', MX: '911', PH: '911', GB: '999', IE: '999', HK: '999', AU: '000', NZ: '111', JP: '119', SG: '995', IN: '112' };
  function emergencyNo() {
    const c = window.MM_CONFIG || {}; if (c.EMERGENCY_NUMBER) return String(c.EMERGENCY_NUMBER);
    let r = ''; try { r = new Intl.Locale(navigator.language).maximize().region || ''; } catch (e) {}
    try { if (/^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) r = 'IN'; } catch (e) {}
    return EMG[r] || '112';                              // 112 reaches emergency services from any mobile phone in most countries
  }
  function safety() {
    const on = ['Chest pain', 'Shortness of breath'].includes(selSym) || selSev === 5, n = emergencyNo();
    $('safety').hidden = !on; $('safetyCall').href = 'tel:' + n; $('safetyCall').lastChild.textContent = 'Call ' + n;
  }
  SYMS.forEach(([n, i, c]) => { const b = mk('button', 'sy'); b.type = 'button'; b.style.setProperty('--c', c); b.append(ic(i), document.createTextNode(n)); b.setAttribute('aria-pressed', 'false');
    b.onclick = () => { selSym = selSym === n ? '' : n; Q('#sg .sy').forEach(x => x.setAttribute('aria-pressed', String(x === b && !!selSym))); $('syOtherWrap').hidden = selSym !== 'Other'; $('syMsg').textContent = ''; safety(); }; $('sg').append(b); });
  [1, 2, 3, 4, 5].forEach(n => { const b = mk('button', '', String(n)); b.type = 'button'; b.setAttribute('aria-label', `${n}, ${SEV[n - 1]}`); b.setAttribute('aria-pressed', String(n === 3)); b.dataset.tip = SEV[n - 1]; b.classList.add('tipb');
    b.onclick = () => { selSev = n; Q('#sev button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('sevTxt').textContent = `${n} – ${SEV[n - 1]}`; safety(); }; $('sev').append(b); });
  $('syDate').value = today(); $('syTime').value = new Date().toTimeString().slice(0, 5);
  $('symF').onsubmit = async e => { e.preventDefault(); const sev = selSev, other = selSym === 'Other', nm = other ? $('syOther').value.trim() : selSym, msg = t => $('syMsg').textContent = t;
    if (!selSym) return msg('Please tap a symptom first.'); if (!nm) return msg('Please describe the symptom.');
    const row = { symptom: nm, severity: sev, day: $('syDate').value || today(), at_time: $('syTime').value || null, duration: $('syDur').value || null, note: $('syNote').value.trim() || null };
    let { error } = await db.from('symptom_logs').insert(row), tip = '';
    if (error && /at_time|duration|schema cache/i.test(error.message)) {            // database not updated yet: keep the details in the note instead
      const extra = [row.at_time && 'Time ' + row.at_time, row.duration && 'Lasted ' + row.duration].filter(Boolean).join(', ');
      ({ error } = await db.from('symptom_logs').insert({ symptom: nm, severity: sev, day: row.day, note: [extra, row.note].filter(Boolean).join(' · ') || null })); tip = ' (Time and duration were saved inside the note.)'; }
    if (error) return msg(friendly(error));
    msg('Saved.' + tip); safety();
    $('syNote').value = ''; $('syOther').value = ''; loadSym(); };
  function fillFilter() { const cu = $('fSym').value, names = [...new Set(sym.map(s => s.symptom))].sort(); $('fSym').replaceChildren(new Option('All symptoms', ''), ...names.map(n => new Option(n, n))); $('fSym').value = names.includes(cu) ? cu : ''; }
  function bars(el) {                                    // fixed-height chart: bars are scaled against a labelled axis
    const days = [], main = el.id === 'pulse'; for (let i = 6; i >= 0; i--) { const dd = ago(i); days.push([dd, sym.filter(s => s.day === dd).length]); }
    const top = Math.max(2, Math.max(...days.map(d => d[1]))), max = top % 2 ? top + 1 : top;
    el.replaceChildren(); el.classList.add('chart2');
    const cap = mk('p', 'ccap', 'Symptoms logged per day'), plot = mk('div', 'cplot'), yax = mk('div', 'yax'), cols = mk('div', 'cols');
    [max, max / 2, 0].forEach(v => yax.append(mk('span', '', String(v))));
    days.forEach(([dd, n]) => { const c = mk('div'), w = mk('div', 'cbw'), bar = mk('i'); bar.style.height = n ? Math.max(8, n / max * 100) + '%' : '3px'; if (!n) bar.className = 'z'; if (n) bar.append(mk('b', '', String(n))); w.append(bar);
      c.append(w, mk('small', '', new Date(dd + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2))); cols.append(c); });
    plot.append(yax, cols); el.append(cap, plot);
    if (main) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Symptoms logged per day over the last 7 days: ' + days.map(d => d[1]).join(', ')); }
  }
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
    symFit();
  }
  let symAll = false;
  function symFit() {
    const box = $('symList'), btn = $('symMore'), kids = [...box.children], n = kids.length;
    if (n <= 3) { box.style.maxHeight = ''; box.classList.remove('scr'); btn.hidden = true; return; }
    btn.hidden = false; btn.textContent = symAll ? 'Show fewer' : 'See all (' + n + ')'; btn.setAttribute('aria-expanded', symAll);
    if (symAll) { box.style.maxHeight = ''; box.classList.remove('scr'); return; }
    if (!box.offsetParent) return;                                   // hidden right now (another page is showing): measured again when it appears
    const top = box.getBoundingClientRect().top - box.scrollTop, b = kids[2].getBoundingClientRect().bottom - top; if (b <= 0) return;
    const v = Math.ceil(b + 2) + 'px'; if (box.style.maxHeight !== v) box.style.maxHeight = v; box.classList.add('scr');
  }
  if (window.ResizeObserver) new ResizeObserver(() => { if ($('symList').children.length) symFit(); }).observe($('symList').parentElement);
  window.addEventListener('mm:view', () => setTimeout(symFit, 60));
  $('symMore').onclick = () => { symAll = !symAll; symFit(); if (!symAll) $('symList').scrollTop = 0; };
  addEventListener('resize', () => { if ($('symList').children.length) symFit(); });
  document.addEventListener('mm:applied', () => setTimeout(symFit, 50));
  $('fDate').onchange = $('fSym').onchange = hist;
  $('fClear').onclick = () => { $('fDate').value = ''; $('fSym').value = ''; hist(); };
  const fShow = () => { $('fClear').hidden = !($('fDate').value || $('fSym').value); }; ['fDate', 'fSym', 'fClear'].forEach(k => $(k).addEventListener('change', fShow)); $('fClear').addEventListener('click', fShow);

  window.MMApp = { emergencyNo, data: () => data, stOf, fmt, toggle, go, toast, ask, icon: ic, today, userKey: () => userKey, view: () => cur };
  go(['landing', 'login', 'register'].includes(start) ? start : 'landing', { replace: true });
})();
