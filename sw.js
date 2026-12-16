// MediMind service worker: shows reminder notifications and handles their buttons, even when no MediMind tab is open
// (as far as the browser allows). It never marks a dose as taken by itself: "Take Now" opens MediMind to confirm.
importScripts('remind-core.js');
const DBN = 'mm-sw', K = 'state';
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const get = async () => { const d = await idb(); return new Promise(ok => { const q = d.transaction('kv').objectStore('kv').get(K); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); };
const put = async v => { const d = await idb(); return new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, K); t.oncomplete = ok; t.onerror = ok; }); };
const say = async m => (await clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach(c => c.postMessage(m));
const merge = (a = {}, b = {}) => { const o = { ...a }; for (const k in b) if (!o[k] || b[k].until > o[k].until) o[k] = b[k]; return o; };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));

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
  const url = e.action === 'take' ? `./?take=${encodeURIComponent(id)}#schedule` : './#schedule';
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window', includeUncontrolled: true }), c = all.find(x => 'focus' in x);
    if (c) { await c.focus(); if (e.action === 'take') c.postMessage({ type: 'take', id }); else c.postMessage({ type: 'goto', v: 'schedule' }); } else await clients.openWindow(url);
  })());
});
// Closing/swiping a notification away does nothing on purpose: the dose stays pending in MediMind.
