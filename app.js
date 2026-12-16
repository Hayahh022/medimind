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
const today = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
const ST = { taken: 'Taken', missed: 'Missed', due: 'Due now', up: 'Upcoming' };
function doseState(x, done) {                      // a dose is Missed 60 min after its time
  if (done) return 'taken';
  const n = new Date(), diff = n.getHours() * 60 + n.getMinutes() - (+x.time.slice(0, 2) * 60 + +x.time.slice(3, 5));
  return diff > 60 ? 'missed' : diff >= -30 ? 'due' : 'up';
}

// 2) Accessibility settings, remembered on this device
let S = {}; try { S = JSON.parse(localStorage.getItem('mm') || '{}'); } catch (e) {}
function applySettings() {
  document.documentElement.style.fontSize = (S.size || 18) + 'px';
  document.body.dataset.theme = S.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); document.body.dataset.cb = S.cb || '';
  $('size').value = S.size || 18; $('theme').value = S.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); $('cb').value = S.cb || '';
}
for (const k of ['size', 'theme', 'cb']) $(k).onchange = e => {
  S[k] = e.target.value; try { localStorage.setItem('mm', JSON.stringify(S)); } catch (x) {} applySettings();
};
applySettings();

// 3) Login (Supabase Auth handles password hashing, sessions, email confirmation)
const say = t => $('msg').textContent = t;
$('authForm').onsubmit = async e => { e.preventDefault();
  const { error } = await db.auth.signInWithPassword({ email: $('email').value, password: $('pw').value });
  if (error) say(error.message); };
$('out').onclick = () => db.auth.signOut();
db.auth.onAuthStateChange((_, s) => { const on = !!s;
  $('auth').hidden = on; $('app').hidden = !on; $('out').hidden = !on;
  if (on) load(); });

// 4) Doses. Queries never send a user id: the database applies it from the login session.
//    One row in dose_logs = one scheduled dose (medicine row + day); unique(medicine_id, day) makes duplicates impossible.
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
async function load() {
  const [m, l] = await Promise.all([db.from('medicines').select('*').order('time'),
    db.from('dose_logs').select('medicine_id,day,taken_at').gte('day', daysAgo(6))]);
  const hist = l.data || [], meds = m.data || [], t = today();
  const taken = new Set(hist.filter(r => r.day === t).map(r => r.medicine_id));
  document.dispatchEvent(new CustomEvent('mm:data', { detail: { meds, taken, hist } }));
  list('allergies'); list('emergency_contacts');
}
// Record or undo ONE dose. Marking twice is harmless (ignoreDuplicates), so a double tap or a notification plus a tap never makes two records.
async function setTaken(id, on) {
  const r = on ? await db.from('dose_logs').upsert({ medicine_id: id, day: today() }, { onConflict: 'medicine_id,day', ignoreDuplicates: true })
               : await db.from('dose_logs').delete().eq('medicine_id', id).eq('day', today());
  return r.error;
}

// 5) Allergies and emergency contacts share one small list helper
async function list(t) {
  const { data } = await db.from(t).select('*'), tb = $(t); tb.replaceChildren();
  document.dispatchEvent(new CustomEvent('mm:list', { detail: { t, data: data || [] } }));
  const td0 = (tr, v, l) => { const td = tr.insertCell(); td.textContent = v; td.dataset.label = l; return td; };
  if (!(data || []).length) { td0(tb.insertRow(), 'Nothing added yet.', '').colSpan = 3; return; }
  data.forEach(r => { const tr = tb.insertRow();
    if (t === 'allergies') { td0(tr, r.allergen, 'Allergen'); td0(tr, r.reaction || 'Not provided', 'Reaction'); }
    else { td0(tr, r.name, 'Name'); const a = document.createElement('a'); a.href = 'tel:' + r.phone.replace(/[^+\d]/g, ''); a.textContent = r.phone; td0(tr, '', 'Phone').append(a); }
    const d = document.createElement('button'); d.className = 'ib alt bad'; d.setAttribute('aria-label', 'Remove this entry'); d.dataset.tip = 'Remove'; d.append(MMIcon('trash'));
    d.onclick = async () => { if (confirm('Remove this entry?')) { await db.from(t).delete().eq('id', r.id); list(t); } };
    tr.insertCell().append(d); });
}
document.querySelectorAll('form[data-t]').forEach(f => f.onsubmit = async e => { e.preventDefault();
  await db.from(f.dataset.t).insert(Object.fromEntries(new FormData(f))); f.reset(); list(f.dataset.t); });
