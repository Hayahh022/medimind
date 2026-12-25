// MediMind service worker: shows reminder notifications and handles their buttons, even when no MediMind tab is open
// (as far as the browser allows). It never marks a dose as taken by itself: "Take Now" opens MediMind to confirm.
importScripts('remind-core.js');
const DBN = 'mm-sw', K = 'state';
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const get = async () => { const d = await idb(); return new Promise(ok => { const q = d.transaction('kv').objectStore('kv').get(K); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); };
const put = async v => { const d = await idb(); return new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, K); t.oncomplete = ok; t.onerror = ok; }); };
const say = async m => (await clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach(c => c.postMessage(m));
const merge = (a = {}, b = {}) => { const o = { ...a }; for (const k in b) if (!o[k] || b[k].until > o[k].until) o[k] = b[k]; return o; };

// ---------- Offline: keep the app itself (never your health data) so it opens without a connection ----------
const CACHE = 'mm-shell-v28', CDN = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const SHELL = ['./', 'index.html', 'privacy.html', 'styles.css', 'hero.css', 'manifest.webmanifest', 'config.js', 'theme-init.js', 'storage.js', 'icons.js', 'remind-core.js', 'app.js', 'parser.js', 'preprocess.js', 'scan.js', 'refill.js', 'health.js',
  'account.js', 'meds-data.js', 'art-data.js', 'scene.js', 'hero.js', 'ui.js', 'reminders.js', 'prefs.js', 'lang-hi.js', 'lang-ml.js', 'emergency.js', 'i18n.js', 'offline.js', 'assets/favicon.png', 'assets/icon-192.png', 'assets/logo-word-light.png', 'assets/logo-word-dark.png', 'assets/logo-word-ink.png', 'assets/logo-word-white.png', 'assets/hero-art.jpg', 'assets/hero-art-dark.jpg'];
const LIBS = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js'];   // needed to start the app, so saved at install (the first visit loads it before this worker is in charge)
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled([...SHELL.map(u => c.add(u)), ...LIBS.map(u => fetch(u, { mode: 'cors' }).then(r => c.put(u, r)))]))); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('mm-shell-') && k !== CACHE) await caches.delete(k); await clients.claim(); })()));
const keep = async (req, res) => { if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(), c = await caches.open(CACHE); c.put(req, copy); } return res; };
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url);
  if (u.origin === location.origin) {                              // our own files: newest when online (3 s patience), saved copy otherwise
    if (u.pathname.endsWith('/sw.js')) return;
    e.respondWith((async () => {
      const net = fetch(r).then(res => keep(r, res)), hit = () => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : undefined));
      try { return await Promise.race([net, new Promise((_, no) => setTimeout(no, 3000))]); } catch (x) { net.catch(() => {}); return (await hit()) || net; }
    })());
  } else if (CDN.includes(u.hostname)) {                           // libraries and fonts: saved copy first, refreshed in the background
    e.respondWith((async () => { const m = await caches.match(r); const net = fetch(r).then(res => keep(r, res)).catch(() => m); return m || net; })());
  }                                                                 // everything else (the database and login) is never touched or stored
});

async function closeDone(st) {                                  // a dose recorded as taken stops its notification at once
  const t = new Set(st.taken || []); (await self.registration.getNotifications()).forEach(n => { if (n.data && t.has(n.data.id)) n.close(); });
}
async function tick() {
  const st = await get(); if (!st || !st.prefs || !st.prefs.on || self.Notification.permission !== 'granted') return;
  await closeDone(st);
  const copy = JSON.parse(JSON.stringify(st)), due = MMCore.plan(copy, Date.now()); if (!due.length) return;
  for (const m of due) await self.registration.showNotification(MMCore.TITLE, MMCore.opts(m, st.prefs));
  st.sent = copy.sent; await put(st);
}
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'sync') e.waitUntil((async () => { const old = (await get()) || {}; const st = { day: m.day, meds: m.meds, taken: m.taken, prefs: m.prefs, user: m.user,
    snoozes: merge(old.snoozes, m.snoozes), sent: old.user === m.user && old.day === m.day ? old.sent || {} : {} };
    if (m.clearSnooze) m.clearSnooze.forEach(id => delete st.snoozes[id]); await put(st); await say({ type: 'snoozes', snoozes: st.snoozes }); await tick(); })());
  if (m.type === 'tick') e.waitUntil(tick());
  if (m.type === 'getSnoozes') e.waitUntil((async () => say({ type: 'snoozes', snoozes: ((await get()) || {}).snoozes || {} }))());
});
self.addEventListener('periodicsync', e => { if (e.tag === 'mm-remind') e.waitUntil(tick()); });
self.addEventListener('push', e => e.waitUntil((async () => {   // optional server push (see supabase/functions); same notification, same buttons
  let d = {}; try { d = e.data.json(); } catch (x) {} const st = (await get()) || { prefs: {} }, day = new Date().toLocaleDateString('en-CA');
  if (d.id && st.day === day && (st.taken || []).includes(d.id)) return;
  const sn = (st.snoozes || {})[d.id]; if (sn && sn.day === day && sn.until > Date.now()) return;
  await self.registration.showNotification(MMCore.TITLE, MMCore.opts({ id: d.id || 'x', name: d.name || 'Medicine', dose: d.dose || '', time: d.time || '00:00' }, st.prefs || {}));
})()));
self.addEventListener('notificationclick', e => {
  const n = e.notification, id = n.data && n.data.id; n.close();
  if (e.action === 'snooze') return e.waitUntil((async () => {   // snooze: the dose stays pending; the next reminder comes after the chosen time
    const st = (await get()) || { prefs: {}, snoozes: {} }, mins = (st.prefs && st.prefs.snooze) || 10, v = { day: new Date().toLocaleDateString('en-CA'), until: Date.now() + mins * 60000 };
    st.snoozes = { ...(st.snoozes || {}), [id]: v }; await put(st); await say({ type: 'snoozed', id, ...v }); })());
  if (n.data && n.data.refill) return e.waitUntil((async () => {          // refill reminder: "Remind Tomorrow" / "Refilled" are finished inside MediMind
    const act = e.action || 'rf-open', all = await clients.matchAll({ type: 'window', includeUncontrolled: true }), c = all.find(x => 'focus' in x);
    if (c) { await c.focus(); if (act !== 'rf-open') c.postMessage({ type: 'refill', act, key: n.data.refill }); else c.postMessage({ type: 'goto', v: 'medicines' }); }
    else await clients.openWindow(act === 'rf-open' ? './#medicines' : `./?rf=${act}:${encodeURIComponent(n.data.refill)}#medicines`);
  })());
  const url = e.action === 'take' ? `./?take=${encodeURIComponent(id)}#schedule` : './#schedule';
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true }), c = all.find(x => 'focus' in x);
    if (c) { await c.focus(); if (e.action === 'take') c.postMessage({ type: 'take', id }); else c.postMessage({ type: 'goto', v: 'schedule' }); } else await clients.openWindow(url);
  })());
});
// Closing/swiping a notification away does nothing on purpose: the dose stays pending in MediMind.
