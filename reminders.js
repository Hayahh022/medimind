// Reminder settings, in-app banner, snooze, "Take now" confirmation and the link to the service worker.
(function () {
  const $ = id => document.getElementById(id), Q = s => [...document.querySelectorAll(s)], A = () => window.MMApp;
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const DEF = { on: false, sound: true, vib: true, inapp: true, repeat: 15, snooze: 10, quiet: false, qs: '22:00', qe: '07:00' };
  const ls = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  let P = { ...DEF, ...(ls.get('mm_rem') || {}) }, SN = ls.get('mm_snz') || {}, reg = null, pending = new URLSearchParams(location.search).get('take'), pushOn = false;
  const supported = 'Notification' in window, perm = () => supported ? Notification.permission : 'unsupported';
  const day = () => new Date().toLocaleDateString('en-CA');
  const save = () => { ls.set('mm_rem', P); sync(); pushPrefs(); if (typeof saveSettings === 'function') saveSettings(); };   // saveSettings stamps the time and lets prefs.js sync to the account

  // ----- service worker -----
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(async r => { reg = r; await navigator.serviceWorker.ready;
      try { if ('periodicSync' in r && perm() === 'granted') await r.periodicSync.register('mm-remind', { minInterval: 15 * 60000 }); } catch (e) {}
      try { pushOn = !!(await r.pushManager.getSubscription()); } catch (e) {} post({ type: 'getSnoozes' }); sync(); status(); }).catch(() => status());
    navigator.serviceWorker.addEventListener('message', e => { const m = e.data || {};
      if (m.type === 'snoozes' || m.type === 'snoozed') { const inc = m.type === 'snoozed' ? { [m.id]: { day: m.day, until: m.until } } : m.snoozes; let ch = false;
        for (const k in inc) if (!SN[k] || inc[k].until > SN[k].until) { SN[k] = inc[k]; ch = true; } if (ch) { ls.set('mm_snz', SN); redraw(); } }
      if (m.type === 'take') takeById(m.id); if (m.type === 'goto') A().go(m.v); });
  }
  const post = m => { const w = reg && (reg.active || navigator.serviceWorker.controller); if (w) w.postMessage(m); };
  const data = () => A() ? A().data() : null;
  function sync(extra) {
    const d = data(); if (!d) return; post({ type: 'sync', day: day(), user: A().userKey(), prefs: P, snoozes: SN, meds: [...d.meds, ...(d.later || [])].map(m => ({ repeat_unit: m.repeat_unit, repeat_every: m.repeat_every, repeat_days: m.repeat_days, repeat_start: m.repeat_start, id: m.id, name: m.name, dose: m.dose, time: m.time.slice(0, 5) })), taken: [...d.taken], ...extra });
    if (!reg && P.on && perm() === 'granted') fallback();
  }
  function fallback() {                                         // no service worker (e.g. plain http): notify from the page, only while it is open
    const d = data(), st = { day: day(), meds: d.meds.map(m => ({ ...m, time: m.time.slice(0, 5) })), taken: [...d.taken], prefs: P, snoozes: SN, sent: ls.get('mm_sent') || {} };
    MMCore.plan(st, Date.now()).forEach(m => { const n = new Notification(MMCore.TITLE, { body: MMCore.opts(m, P).body, tag: 'dose-' + m.id, icon: 'assets/icon-192.png', silent: !P.sound }); n.onclick = () => { focus(); A().go('schedule'); }; }); ls.set('mm_sent', st.sent);
  }
  const redraw = () => { const d = data(); if (d) document.dispatchEvent(new CustomEvent('mm:data', { detail: d })); };

  // ----- snooze / take -----
  const snoozeUntil = id => { const s = SN[id]; return s && s.day === day() ? s.until : 0; };
  function setSnooze(m, mins) { SN[m.id] = { day: day(), until: Date.now() + mins * 60000 }; ls.set('mm_snz', SN); sync(); redraw(); A().toast(`Reminder for ${m.name} in ${mins >= 60 ? mins / 60 + ' hour' : mins + ' min'}. The dose stays pending.`); }
  async function snoozeMenu(m) {
    const v = await A().ask({ title: 'Remind me later', icon: 'snooze', body: `${m.name} at ${A().fmt(m.time)} stays pending. Remind me in:`, actions: [5, 10, 15, 30, 60].map(n => ({ label: n === 60 ? '1 hour' : n + ' min', value: n, cls: n === P.snooze ? 'solid' : 'alt' })).concat([{ label: 'Cancel', value: null, cls: 'ghost' }]) });
    if (v) setSnooze(m, v);
  }
  async function take(m) {                                      // always confirms; never creates a second record
    if (data().taken.has(m.id)) return A().toast(`${m.name} at ${A().fmt(m.time)} is already recorded as taken.`);
    const v = await A().ask({ title: 'Mark as taken?', icon: 'checkCircle', body: `${m.name}${m.dose ? ' ' + m.dose : ''} · ${A().fmt(m.time)}`, actions: [{ label: 'Yes, I took it', value: 'y', cls: 'solid' }, { label: 'Not yet', value: null, cls: 'alt' }] });
    if (v !== 'y') return; delete SN[m.id]; ls.set('mm_snz', SN); await A().toggle(m); sync({ clearSnooze: [m.id] });
  }
  function takeById(id) {                                       // from a notification's "Take Now" button
    const m = data() && data().meds.find(x => x.id === id); if (!m) { pending = id; return; } pending = null; history.replaceState(history.state, '', location.pathname + '#schedule');
    if (A().view() !== 'schedule') A().go('schedule'); take(m);
  }
  const focus = () => { try { window.focus(); } catch (e) {} };

  // ----- banner: unresolved doses stay visible until recorded -----
  function banner() {
    const b = $('rbanner'), d = data(); b.replaceChildren();
    const list = !P.inapp || !d || !A().userKey() ? [] : d.meds.filter(m => { const s = A().stOf(m); return (s === 'due' || s === 'missed') && snoozeUntil(m.id) < Date.now(); }).slice(0, 1);
    b.hidden = !list.length || !['home', 'medicines', 'symptoms', 'health', 'settings'].includes(A().view());   // the Schedule timeline already shows every dose
    list.forEach(m => { const r = mk('div', 'rb'), tx = mk('div', 'tx'), a = mk('div', 'acts'); r.setAttribute('role', 'alert'); const ci = mk('span', 'chip-i due'); ci.append(A().icon('bellRing'));
      tx.append(mk('b', '', A().stOf(m) === 'missed' ? `${m.name} was due at ${A().fmt(m.time)}` : `Time for ${m.name}`), mk('small', 'mu', 'Have you taken it? Open Schedule for the rest.'));
      const t = mk('button', 'solid'); t.append(A().icon('check'), document.createTextNode('Take now')); t.onclick = () => take(m);
      const s = mk('button', 'alt ib', ''); s.append(A().icon('snooze')); s.dataset.tip = 'Remind me later'; s.setAttribute('aria-label', 'Remind me later'); s.classList.add('tipb'); s.onclick = () => snoozeMenu(m); a.append(s, t); r.append(ci, tx, a); b.append(r); });
  }

  // ----- permission, push, settings page -----
  let wanted = false;                                            // the person asked for reminders
  function help() {
    const none = !supported;
    return A().ask({ title: none ? 'Notifications are not supported here' : 'Notifications are blocked', icon: 'bellRing',
      body: none ? 'Try Chrome, Edge or Firefox. On iPhone, add MediMind to the Home Screen first.' : 'Your browser is blocking them, so MediMind cannot ask again. Click the icon left of the web address, set Notifications to Allow, then reload the page.',
      actions: (none ? [] : [{ label: 'Reload page', value: 'r', cls: 'solid' }]).concat([{ label: 'Close', value: null, cls: 'alt' }]) }).then(v => { if (v === 'r') location.reload(); });
  }
  async function turnOn() {
    P.on = true; save(); status(); A().toast('Notifications are on.');
    try { if (reg && 'periodicSync' in reg) await reg.periodicSync.register('mm-remind', { minInterval: 15 * 60000 }); } catch (e) {}
    await subscribePush(); status();
  }
  async function request() {
    wanted = true; if (!supported || perm() === 'denied') { status(); return help(); }
    if (perm() === 'default') { try { await Notification.requestPermission(); } catch (e) {} }   // only ever called from a tap
    if (perm() === 'granted') return turnOn();
    P.on = false; save(); status(); if (perm() === 'denied') return help();
    A().toast('Permission was not given. Tap Enable notifications and choose Allow.');
  }
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  async function subscribePush() {                              // optional: needs VAPID_PUBLIC_KEY in config.js and the push_subscriptions table (see README)
    const key = (window.MM_CONFIG || {}).VAPID_PUBLIC_KEY; if (!key || !reg || !('PushManager' in window)) return;
    try { const s = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }); pushOn = true; await pushPrefs(s); } catch (e) { pushOn = false; }
  }
  let pt = 0; function pushPrefs(s) { clearTimeout(pt); pt = setTimeout(async () => { try { const sub = s || (reg && await reg.pushManager.getSubscription()); if (!sub || typeof db === 'undefined') return; const j = sub.toJSON();
    if (!P.on) return void await db.from('push_subscriptions').delete().eq('endpoint', j.endpoint);
    await db.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, prefs: P, updated_at: new Date().toISOString() }, { onConflict: 'endpoint' }); } catch (e) {} }, s ? 0 : 600); }
  function status() {
    const el = $('rStatus'); if (!el) return; const p = perm(), t = $('rStatusT'), x = $('rStatusP'); el.className = 'status'; const ios = /iPad|iPhone|iPod/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (p === 'unsupported') { el.classList.add('d'); t.textContent = 'Notifications are not supported here'; x.textContent = ios && !standalone ? 'On iPhone and iPad, tap Share, then “Add to Home Screen”, and open MediMind from there. Reminders then work as notifications.' : 'This browser cannot show notifications. Dose status is still shown inside MediMind. Try Chrome, Edge, Firefox or Safari.'; }
    else if (p === 'denied') { el.classList.add('d'); t.textContent = 'Notifications are blocked'; x.textContent = 'Allow them in your browser’s site settings (click the icon left of the web address, then Notifications), then reload this page.'; }
    else if (p === 'granted') { el.classList.add('g'); t.textContent = P.on ? 'Notifications are on' : 'Allowed, but switched off here'; x.textContent = pushOn ? 'Background push is active, so reminders can arrive even when the browser is closed.' : (reg ? 'Reminders are delivered by MediMind’s background worker. Browsers may pause it when fully closed or in battery saver, so a reminder can be late. Doses always stay pending inside MediMind.' : 'No background worker is available (it needs https). Reminders appear only while MediMind is open.'); }
    else { t.textContent = 'Not enabled yet'; x.textContent = 'Tap “Enable notifications”. Your browser will ask for permission once.'; }
    const sw = (id, on) => $(id).setAttribute('aria-checked', String(!!on)); sw('rOn', P.on && p === 'granted'); sw('rSound', P.sound); sw('rVib', P.vib); sw('rIn', P.inapp); sw('rQ', P.quiet);
    $('rEnable').hidden = p === 'granted' && P.on; $('rTest').disabled = false;
    $('rVibNote').textContent = 'vibrate' in navigator ? 'Short buzz on phones that support it' : 'Not supported on this device (most desktops and iPhones)';
    Q('#rRep button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === +P.repeat))); Q('#rSnz button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === +P.snooze)));
    $('rQs').value = P.qs; $('rQe').value = P.qe; $('rQt').style.opacity = P.quiet ? 1 : .5; $('rQs').disabled = $('rQe').disabled = !P.quiet;
  }
  $('rEnable').onclick = request;
  $('rOn').onclick = () => { if (P.on) { P.on = false; save(); status(); } else request(); };
  [['rSound', 'sound'], ['rVib', 'vib'], ['rIn', 'inapp'], ['rQ', 'quiet']].forEach(([id, k]) => $(id).onclick = () => { P[k] = !P[k]; save(); status(); banner(); });
  Q('#rRep button').forEach(b => b.onclick = () => { P.repeat = +b.dataset.n; save(); status(); }); Q('#rSnz button').forEach(b => b.onclick = () => { P.snooze = +b.dataset.n; save(); status(); });
  $('rQs').onchange = () => { P.qs = $('rQs').value || DEF.qs; save(); }; $('rQe').onchange = () => { P.qe = $('rQe').value || DEF.qe; save(); };
  async function test() {
    if (perm() !== 'granted') { await request(); if (perm() !== 'granted') return; }
    const m = { id: 'test', name: 'Test reminder', dose: '', time: new Date().toTimeString().slice(0, 5) }, o = MMCore.opts(m, P); o.tag = 'mm-test'; o.data = { id: 'test' }; delete o.actions;
    try {
      const r = reg && reg.active ? reg : ('serviceWorker' in navigator ? await Promise.race([navigator.serviceWorker.ready, new Promise(ok => setTimeout(ok, 3000, null))]) : null);
      if (r) await r.showNotification(MMCore.TITLE, o); else new Notification(MMCore.TITLE, { body: o.body, icon: o.icon, silent: o.silent });
      A().toast('Test sent. If you see nothing, check that your device allows browser notifications and Do Not Disturb is off.');
    } catch (e) { A().toast('Could not show a notification. Please check your browser’s notification settings.'); }
  }
  $('rTest').onclick = test;
  function changed() { if (wanted && perm() === 'granted' && !P.on) turnOn(); else status(); }
  if (navigator.permissions) navigator.permissions.query({ name: 'notifications' }).then(s => { s.onchange = changed; }).catch(() => {});
  window.addEventListener('focus', changed);
  if (typeof db !== 'undefined') db.auth.onAuthStateChange(async e => { if (e !== 'SIGNED_OUT') return;
    SN = {}; try { localStorage.removeItem('mm_snz'); localStorage.removeItem('mm_sent'); } catch (x) {}
    post({ type: 'sync', day: day(), user: '', prefs: { on: false }, snoozes: {}, meds: [], taken: [] });
    try { if (reg) { (await reg.getNotifications()).forEach(n => n.close()); const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); pushOn = false; } } catch (x) {} });
  // Exact timer for the next dose: the reminder fires within a second of its time while MediMind is open (the 30 s check below is the backstop).
  let nextT = 0;
  function armNext() {
    clearTimeout(nextT); const d = data(); if (!d || !d.meds.length) return; const n = new Date(), nowM = n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60; let best = Infinity;
    d.meds.forEach(m => { if (d.taken.has(m.id)) return; const dt = +m.time.slice(0, 2) * 60 + +m.time.slice(3, 5) - nowM; if (dt > 0 && dt < best) best = dt; });
    if (best < Infinity) nextT = setTimeout(() => { redraw(); post({ type: 'tick' }); }, best * 60000 + 300);
  }
  document.addEventListener('mm:data', () => { banner(); sync(); armNext(); if (pending) takeById(pending); });
  window.addEventListener('mm:view', () => { banner(); if (A().view() === 'settings') status(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { post({ type: 'getSnoozes' }); redraw(); } });
  const sig = () => { const d = data(); return d ? d.meds.map(m => m.id + A().stOf(m) + snoozeUntil(m.id)).join() : ''; };
  let lastSig = ''; document.addEventListener('mm:data', () => { lastSig = sig(); });
  setInterval(() => { if (data() && data().meds.length) { if (sig() !== lastSig) redraw(); post({ type: 'tick' }); } }, 30000);   // only redraw when a label would change, so taps and animations are never cut off   // keeps Due / Missed labels current and nudges the worker
  const apply = o => { Object.assign(P, o); ls.set('mm_rem', P); sync(); status(); banner(); };   // preferences arriving from the account (no write-back)
  window.MMRem = { snoozeUntil, take, snoozeMenu, takeById, prefs: () => P, apply };
  status();
})();
