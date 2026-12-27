// 1) Supabase values now live in config.js. Find them at (Project Settings > API). The anon key is meant to be public;
//    your data is protected by the row-level security rules in supabase/schema.sql.
const CFG = window.MM_CONFIG || {};                // set in config.js
const cfgOk = /^https:\/\/\S+$/.test(CFG.SUPABASE_URL || '') && !/YOUR/.test(CFG.SUPABASE_URL) && (CFG.SUPABASE_ANON_KEY || '').length > 20 && !/^YOUR/.test(CFG.SUPABASE_ANON_KEY);
const db = cfgOk ? supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : (() => {
  // Setup-help stand-in so the page still works (themes, text size) and explains what is missing.
  const r = { data: [], error: { message: 'Setup needed: open config.js and paste your Supabase URL and anon key.' } };
  const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? f => f(r) : q, apply: () => q });
  return { auth: new Proxy({}, { get: (_, k) => k === 'onAuthStateChange' ? f => setTimeout(() => f('INITIAL_SESSION', null)) : async () => r }), from: () => q, rpc: async () => r };
})();
if (!cfgOk) document.querySelector('.demo').textContent = '⚠ Setup needed: open config.js, paste your Supabase URL and anon key, save, then refresh.';
const $ = id => document.getElementById(id);
// Heavy libraries load only when needed (scanner, PDF), so the first screen paints fast. The service worker keeps them for offline use.
const LAZY = { tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js' }, lazyP = {};
const MMLazy = k => lazyP[k] || (lazyP[k] = new Promise((ok, no) => { const e = document.createElement('script'); e.src = LAZY[k]; e.onload = ok; e.onerror = () => { delete lazyP[k]; no(new Error('Could not load ' + k + '. Check your connection.')); }; document.head.append(e); }));
const today = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
const ST = { taken: 'Taken', missed: 'Missed', due: 'Due now', up: 'Upcoming' };
function doseState(x, done) {                      // a dose is Missed after the grace period (Settings, default 60 min)
  if (done) return 'taken';
  const n = new Date(), diff = n.getHours() * 60 + n.getMinutes() - (+x.time.slice(0, 2) * 60 + +x.time.slice(3, 5));
  return diff > (S.grace || 60) ? 'missed' : diff >= -30 ? 'due' : 'up';
}

// 2) Display and accessibility settings, remembered on this device (and synced to the account, see prefs.js)
//    size: s/m/l/xl   theme: light/dark/auto (follows the device)   cb: '' | rg (red-green friendly) | by (blue-yellow friendly) | hc (high contrast)
//    motion: '' (follow the device) | reduce | allow   grace: minutes before a dose counts as Missed   lang: en | hi
const SIZES = { s: 16, m: 18, l: 22, xl: 26 }, DEFS = { size: 'm', theme: 'auto', cb: '', motion: '', grace: 60, lang: 'en', sync: true };
let S = {}; try { S = JSON.parse(localStorage.getItem('mm') || '{}'); } catch (e) {}
S = { ...DEFS, ...S };
if (/^\d+$/.test(S.size)) S.size = { 18: 'm', 22: 'l', 26: 'xl' }[S.size] || 'm';            // older saved values were pixel sizes
if (S.cb === 'cb') S.cb = 'rg';
if (!SIZES[S.size]) S.size = 'm'; if (!['light', 'dark', 'auto'].includes(S.theme)) S.theme = 'auto'; S.grace = +S.grace || 60;
const darkQ = matchMedia('(prefers-color-scheme: dark)'), motionQ = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = () => S.motion === 'reduce' || (S.motion !== 'allow' && motionQ.matches);
const saveSettings = () => { S.u = Date.now(); try { localStorage.setItem('mm', JSON.stringify(S)); } catch (x) {} document.dispatchEvent(new Event('mm:prefs')); };
function applySettings() {
  // Percent of the browser's own font size, so a person's browser/OS text setting is still respected.
  document.documentElement.style.fontSize = SIZES[S.size] / 16 * 100 + '%'; document.documentElement.lang = S.lang;
  const b = document.body; b.dataset.theme = S.theme === 'auto' ? (darkQ.matches ? 'dark' : 'light') : S.theme; b.dataset.cb = S.cb; b.dataset.motion = reducedMotion() ? 'reduce' : '';
  ['size', 'theme', 'cb', 'grace', 'lang'].forEach(k => { const e = $(k); if (e) e.value = S[k]; }); const m = $('rMotion'); if (m) m.setAttribute('aria-checked', String(reducedMotion()));
  document.dispatchEvent(new Event('mm:applied'));
}
for (const k of ['size', 'theme', 'cb', 'grace', 'lang']) $(k).onchange = e => { S[k] = k === 'grace' ? +e.target.value : e.target.value; saveSettings(); applySettings(); };
darkQ.addEventListener('change', () => { if (S.theme === 'auto') applySettings(); }); motionQ.addEventListener('change', applySettings);
applySettings();

// 3) Login (Supabase Auth handles password hashing, sessions, email confirmation)
// People never see a database or developer message. Known problems get a plain sentence; the original is kept in the console for the developer.
function friendly(e) {
  const m = (e && e.message) || String(e || ''); if (!m) return '';
  if (/invalid login credentials/i.test(m)) return 'That email or password isn’t right. Please try again.';
  if (/email address .* is invalid|unable to validate email/i.test(m)) return 'That email address can’t be used. Please check it for typing mistakes, or try a different one.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for the link we sent.';
  if (/already registered|already been registered/i.test(m)) return 'An account with this email already exists. Try logging in instead.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Please wait a few minutes and try again.';
  if (/failed to fetch|network|load failed/i.test(m)) return 'No connection. Please check your internet and try again.';
  if (/password/i.test(m) && /(short|least|weak|characters)/i.test(m)) return 'Please choose a stronger password (at least 10 characters).';
  if (/setup needed/i.test(m)) return m;                                   // developer setup hint, shown on purpose until config.js is filled in
  console.warn('MediMind: request failed', (e && (e.code || e.status)) || '');   // never log the message itself: it can echo what the user typed
  return 'Something went wrong. Please try again.';
}
let rfReady = null;                                                          // true once supabase/migration_v7.sql has been run (null = not known yet)
// Emails pasted or autofilled from chats and mail apps can carry invisible characters (zero-width or non-breaking spaces) that make a correct address fail.
const cleanEmail = v => (v || '').normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF\u00A0\s]/g, '').toLowerCase();
const say = t => $('msg').textContent = t;
$('authForm').onsubmit = async e => { e.preventDefault();
  const { error } = await db.auth.signInWithPassword({ email: cleanEmail($('email').value), password: $('pw').value });
  if (error) say(friendly(error)); };
$('out').onclick = async () => {
  const O = window.MMOffline; if (O && O.pending()) { await O.flush(); if (O.pending() && !confirm('Some doses you marked are not synced yet, and signing out will discard them. Sign out anyway?')) return; }
  const ok = await MMApp.ask({ title: 'Log out?', body: 'You will need your email and password to log back in.', icon: 'logout', actions: [{ label: 'Stay logged in', value: false }, { label: 'Log out', value: true, cls: 'solid' }] });
  if (!ok) return; db.auth.signOut(); };
// After logging out nothing typed stays on the screen: the login and sign-up forms are emptied.
const wipeForms = () => { ['authForm', 'rgForm'].forEach(i => { const f = $(i); if (f) f.reset(); }); const p = $('pdfPw'); if (p) p.value = ''; ['pw', 'rgPw'].forEach(i => { const e = $(i); if (e) { e.type = 'password'; e.value = ''; } }); document.querySelectorAll('[data-toggle]').forEach(b => { b.textContent = 'Show'; b.setAttribute('aria-pressed', 'false'); }); };
db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT') wipeForms(); const on = !!s; uid = s ? s.user.id : '';
  $('app').hidden = !on; $('out').hidden = !on;
  if (on) load(); });

// 4) Doses. Queries never send a user id: the database applies it from the login session.
//    One row in dose_logs = one scheduled dose (medicine row + day); unique(medicine_id, day) makes duplicates impossible.
const addDays = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
// Refill columns exist only after supabase/migration_v7.sql. If it has not been run, saving falls back to the plain fields.
const RF = ['stock', 'pack_size', 'pills_per_dose', 'course_days', 'start_date', 'refill_days', 'refill_snooze'];
const noRf = r => Object.fromEntries(Object.entries(r).filter(([k]) => !RF.includes(k)));
const rfMissing = e => !!e && /stock|pack_size|pills_per_dose|course_days|start_date|refill_|schema cache/i.test(e.message);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
let uid = '', loadedDay = '';
setInterval(() => { if (loadedDay && loadedDay !== today()) load(); }, 60000);
// "How often?" control shared by the add and edit forms. read() gives the columns to save, or null if incomplete.
function MMFreq(box, m = {}) {
  const el = (t, p, a) => { const e = Object.assign(document.createElement(t), a); if (p) p.append(e); return e; };
  const field = (text, tag, a) => { const l = el('label', box, { className: 'f', textContent: text }); return [el(tag, l, a), l]; };
  box.replaceChildren();
  const [how] = field('How often?', 'select'), [every, evL] = field('Every', 'input', { type: 'number', min: 1, max: 365, value: m.repeat_every || 2 });
  const [unit, unL] = field('Period', 'select'), dayBox = el('fieldset', box, { className: 'f days' }); el('legend', dayBox, { textContent: 'On these days' });
  const checks = [1, 2, 3, 4, 5, 6, 0].map(i => { const l = el('label', dayBox, { textContent: ' ' + 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[i] + ' ' }), c = el('input', null, { type: 'checkbox', value: i, checked: (m.repeat_days || []).includes(i) }); l.prepend(c); return c; });
  const [start, stL] = field('Starting on', 'input', { type: 'date', value: m.repeat_start || today() }), note = el('p', box, { className: 'mu' });
  [['daily', 'Every day'], ['alt', 'Alternate days'], ['days', 'Certain weekdays'], ['week', 'Weekly'], ['month', 'Monthly'], ['custom', 'Custom']].forEach(([v, t]) => el('option', how, { value: v, textContent: t }));
  [['day', 'days'], ['week', 'weeks'], ['month', 'months']].forEach(([v, t]) => el('option', unit, { value: v, textContent: t }));
  const u = m.repeat_unit, n = m.repeat_every || 1, d = m.repeat_days || [];
  how.value = !u ? 'daily' : d.length && n === 1 ? 'days' : d.length ? 'custom' : u === 'day' && n === 2 ? 'alt' : u !== 'day' && n === 1 ? u : 'custom';
  unit.value = u || 'day';
  const read = () => {
    const h = how.value; if (h === 'daily') return { repeat_unit: null, repeat_every: 1, repeat_days: null, repeat_start: null };
    const c = h === 'custom', ru = c ? unit.value : { alt: 'day', days: 'week', week: 'week', month: 'month' }[h], re = c ? +every.value : h === 'alt' ? 2 : 1;
    const rd = h === 'days' || (c && ru === 'week') ? checks.filter(x => x.checked).map(x => +x.value) : null;
    if (!start.value || !Number.isInteger(re) || re < 1 || re > 365 || (h === 'days' && !rd.length)) return null;
    return { repeat_unit: ru, repeat_every: re, repeat_days: rd && rd.length ? rd : null, repeat_start: start.value };
  };
  const show = () => {
    const h = how.value, v = read(); evL.hidden = unL.hidden = h !== 'custom'; dayBox.hidden = !(h === 'days' || (h === 'custom' && unit.value === 'week')); stL.hidden = h === 'daily'; note.hidden = h === 'daily';
    note.textContent = v ? 'Next doses: ' + MMCore.next(v, start.value > today() ? start.value : today(), 3).map(x => new Date(x + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })).join(', ') : 'Choose the days and a start date.';
  };
  box.oninput = box.onchange = show; show();
  return { read };
}
async function load() {
  const O = window.MMOffline; if (O) await O.flush();                      // send any "Taken" taps made while offline first
  const [m, l] = await Promise.all([db.from('medicines').select('*').order('time'),
    db.from('dose_logs').select('medicine_id,day,taken_at').gte('day', daysAgo(6))]);
  let all = m.data || [], hist = l.data || [], offline = false; const t = today(); loadedDay = t;
  if (O && (m.error || l.error) && (O.isNet(m.error) || O.isNet(l.error))) { const sn = O.restore(uid); if (sn) { all = sn.all; hist = sn.hist; offline = true; } }   // no connection: use the saved copy
  else if (O && !m.error && !l.error) O.save(uid, all, hist);
  if (O) ({ all, hist } = O.overlay(all, hist));
  if (all.length) rfReady = 'pills_per_dose' in all[0];
  // A medicine with a prescribed course (course_days) stops here once its last day has passed: no doses, no reminders.
  const over = r => r.course_days && r.start_date && t > addDays(r.start_date, r.course_days - 1), live = all.filter(r => !over(r)), meds = live.filter(r => MMCore.due(r, t)), later = live.filter(r => !MMCore.due(r, t)), ended = all.filter(over);
  const taken = new Set(hist.filter(r => r.day === t).map(r => r.medicine_id));
  document.dispatchEvent(new CustomEvent('mm:data', { detail: { meds, later, ended, taken, hist, offline } }));
  if (!offline) { list('allergies'); }
}
// Record or undo ONE dose. Marking twice is harmless (ignoreDuplicates), so a double tap or a notification plus a tap never makes two records.
async function setTaken(id, on) {
  const O = window.MMOffline, day = today(); setTaken.queued = false;
  const wait = () => { setTaken.queued = true; O.queueTake(id, on, day); return null; };
  if (O && !navigator.onLine) return wait();
  let r; try {
    r = on ? await db.from('dose_logs').upsert({ medicine_id: id, day }, { onConflict: 'medicine_id,day', ignoreDuplicates: true })
           : await db.from('dose_logs').delete().eq('medicine_id', id).eq('day', day);
  } catch (e) { r = { error: e }; }
  if (r.error && O && O.isNet(r.error)) return wait();                       // connection dropped: keep it and sync later
  return r.error;
}

// 5) Allergies and emergency contacts share one small list helper
const NKA = 'No known allergies', isNka = r => r.allergen === NKA;     // "No known allergies" is stored as one ordinary row, so the PDF and the table need no changes
let allergyRows = [];
function syncNka() {                                  // checkbox mirrors the row; the add-allergy form is paused while it is ticked
  const has = allergyRows.some(isNka); $('nka').checked = has;
  document.querySelectorAll('#allergyF input, #allergyF button').forEach(x => x.disabled = has);
}
$('nka').onchange = async e => {
  const on = e.target.checked, real = allergyRows.filter(r => !isNka(r)); let r = {};
  if (on) {
    if (real.length && !confirm('This replaces the allergies already in your list. Continue?')) { e.target.checked = false; return; }
    if (real.length) r = await db.from('allergies').delete().in('id', real.map(x => x.id));
    if (!r.error) r = await db.from('allergies').insert({ allergen: NKA });
  } else r = await db.from('allergies').delete().in('id', allergyRows.filter(isNka).map(x => x.id));
  if (r.error) MMApp.toast(friendly(r.error));
  list('allergies');
};
// Medicine vs allergy check: compares whole words (so "Penicillin V 250mg" matches "Penicillin", but not unrelated look-alikes).
const STOP = new Set(['allergy', 'allergic', 'allergies', 'tablet', 'tablets', 'capsule', 'capsules', 'syrup', 'cream', 'drug', 'medicine', 'medication', 'and', 'the']);
const toks = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(w => w.length >= 3 && !STOP.has(w));
function allergyMatches(name) {
  const mt = toks(name);
  return allergyRows.filter(r => !isNka(r) && toks(r.allergen).some(a => mt.some(m => m === a || (a.length >= 5 && m.startsWith(a)) || (m.length >= 5 && a.startsWith(m)))));
}
async function allergyOk(names) {                     // true = go ahead. Gentle, never blocks: the person can always add anyway.
  const hits = names.flatMap(n => allergyMatches(n).map(r => `“${n}” looks like “${r.allergen}” in your allergy list.`));
  if (!hits.length) return true;
  const v = await MMApp.ask({ title: 'A quick check first', icon: 'alert', body: [...new Set(hits)].join(' ') + ' Please confirm with your doctor or pharmacist that it is safe for you.',
    actions: [{ label: 'Go back', value: false, cls: 'solid' }, { label: 'Add anyway', value: true, cls: 'alt' }] });
  return v === true;
}
async function list(t) {
  const { data, error } = await db.from(t).select('*'), tb = $(t); tb.replaceChildren();
  if (error && window.MMOffline && MMOffline.isNet(error)) { const c = tb.insertRow().insertCell(); c.colSpan = 3; c.textContent = 'Not available offline.'; return; }
  if (t === 'allergies') { allergyRows = data || []; syncNka(); }
  document.dispatchEvent(new CustomEvent('mm:list', { detail: { t, data: data || [] } }));
  const td0 = (tr, v, l) => { const td = tr.insertCell(); td.textContent = v; td.dataset.label = l; return td; };
  if (!(data || []).length) { td0(tb.insertRow(), 'Nothing added yet.', '').colSpan = 3; return; }
  data.forEach(r => { const tr = tb.insertRow();
    if (t === 'allergies') { td0(tr, r.allergen, 'Allergen'); td0(tr, isNka(r) ? '–' : r.reaction || 'Not provided', 'Reaction'); }
    else { td0(tr, r.name, 'Name'); const a = document.createElement('a'); a.href = 'tel:' + r.phone.replace(/[^+\d]/g, ''); a.textContent = r.phone; td0(tr, '', 'Phone').append(a); }
    const d = document.createElement('button'); d.className = 'ib alt bad'; d.setAttribute('aria-label', 'Remove this entry'); d.dataset.tip = 'Remove'; d.append(MMIcon('trash'));
    d.onclick = async () => { if (confirm('Remove this entry?')) { await db.from(t).delete().eq('id', r.id); list(t); } };
    tr.insertCell().append(d); });
}
document.querySelectorAll('form[data-t]').forEach(f => f.onsubmit = async e => { e.preventDefault();
  await db.from(f.dataset.t).insert(Object.fromEntries(new FormData(f))); f.reset(); list(f.dataset.t); });
