// Refill tracking: stock maths, the "time to refill" card (Remind tomorrow / Refilled), and the optional notification.
// Stock and course settings are stored on every row of one medicine (one row = one dose time), so they are always updated for the whole group.
(function () {
  const $ = id => document.getElementById(id), A = () => window.MMApp;
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const diff = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
  const key = m => m.name + '|' + (m.dose || '');
  const dayFmt = d => new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  // g = { m, ds }: the first row and all dose rows of one medicine. taken = Set of dose ids taken today.
  function info(g, t, taken) {
    const m = g.m, per = +m.pills_per_dose || 1, n = g.ds.length, perDay = n * per, th = +m.refill_days || 7;
    const end = m.course_days && m.start_date ? addDays(m.start_date, m.course_days - 1) : null;
    const courseLeft = end ? diff(t, end) + 1 : null;                                  // days left including today
    const r = { end, courseLeft, th, tracked: m.stock != null, perDay };
    if (end) r.day = Math.min(m.course_days, diff(m.start_date, t) + 1);
    if (!r.tracked) return r;
    const todayLeft = g.ds.filter(d => !taken.has(d.id)).length;
    const full = Math.floor(m.stock / perDay);                                        // dose days the pills cover
    r.runOut = MMCore.next(m, t, full + 1)[full] || addDays(t, full); r.supply = diff(t, r.runOut);   // calendar days until they run short
    r.need = courseLeft == null ? Infinity : Array.from({ length: Math.max(0, courseLeft - 1) }, (_, i) => addDays(t, i + 1)).filter(d => MMCore.due(m, d)).length * perDay + (MMCore.due(m, t) ? todayLeft * per : 0);   // pills still needed to finish the course
    r.short = m.stock < r.need;                                                         // a course that is already covered never asks for a refill
    r.out = m.stock < per;
    r.snoozed = !!m.refill_snooze && m.refill_snooze > t;
    r.due = r.short && r.supply <= th;
    r.show = r.due && !r.snoozed;
    return r;
  }
  const tagText = i => !i.tracked ? '' : i.out ? 'Out of pills' : `${i.supply >= 1 ? '~' + i.supply + ' day' + (i.supply > 1 ? 's' : '') : 'Less than a day'} of pills left`;

  async function save(g, patch) {                                                      // one update for the whole medicine
    const { error } = await db.from('medicines').update(patch).in('id', g.ds.map(d => d.id));
    if (error) A().toast(rfMissing(error) ? 'Refill tracking isn’t available yet: the app’s database needs a one-time update.' : friendly(error));
    return !error;
  }
  const groups = d => { const o = {}; d.meds.forEach(m => { (o[key(m)] = o[key(m)] || { m, ds: [] }).ds.push(m); }); return Object.values(o); };

  function amount(g) {                                                                 // small dialog: how many pills did you get?
    return new Promise(res => {
      const prev = document.activeElement, w = mk('div'), box = mk('div', 'box'); w.id = 'dlg'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Refilled');
      const h = mk('div', 'ch'), ci = mk('span', 'chip-i ok'); ci.append(A().icon('pill')); h.append(ci, mk('h2', '', 'Refilled ' + g.m.name)); box.append(h, mk('p', 'mu', 'How many pills do you have now? This replaces the old count.'));
      const i = mk('input'); i.type = 'number'; i.min = 1; i.max = 100000; i.inputMode = 'numeric'; i.value = g.m.pack_size || ''; i.setAttribute('aria-label', 'Pills you have now'); box.append(i);
      const row = mk('div', 'opts2'), ok = mk('button', 'solid', 'Save'), no = mk('button', 'alt', 'Cancel'), bad = mk('p', 'mu'); row.append(ok, no); box.append(bad, row); w.append(box);
      const done = v => { if (reducedMotion()) w.remove(); else { w.classList.add('out'); setTimeout(() => w.remove(), 180); } document.removeEventListener('keydown', esc); if (prev && prev.focus) prev.focus(); res(v); }, esc = e => { if (e.key === 'Escape') done(null); };
      ok.onclick = () => { const n = Math.floor(+i.value); if (!(n >= 1)) return void (bad.textContent = 'Please enter how many pills you have.'); done(n); }; no.onclick = () => done(null);
      i.onkeydown = e => { if (e.key === 'Enter') ok.click(); }; w.onclick = e => { if (e.target === w) done(null); };
      document.body.append(w); document.addEventListener('keydown', esc); i.focus();
    });
  }
  async function refilled(g) {
    const n = await amount(g); if (n == null) return;
    if (await save(g, { stock: n, pack_size: n, refill_snooze: null })) { A().toast(`${g.m.name}: ${n} pills. Refill recorded.`); load(); }
  }
  async function remindTomorrow(g) {
    if (await save(g, { refill_snooze: addDays(A().today(), 1) })) { A().toast(`OK, I’ll remind you about ${g.m.name} tomorrow.`); load(); }
  }

  function card(g, i) {
    const m = g.m, c = mk('div', 'rf'), ci = mk('span', 'chip-i due'), tx = mk('div', 'tx'), a = mk('div', 'acts'); ci.append(A().icon('pill')); c.setAttribute('role', 'status');
    const when = i.out ? 'You have run out' : i.supply < 1 ? 'Less than a day of pills left' : `About ${i.supply} day${i.supply > 1 ? 's' : ''} of pills left (${m.stock} pill${m.stock > 1 ? 's' : ''}), enough until ${dayFmt(i.runOut)}`;
    tx.append(mk('b', '', `Time to refill ${m.name}`), mk('small', 'mu', when + (i.end ? `. Your course ends ${dayFmt(i.end)}.` : '.') + ' Ask your pharmacist or doctor for a refill.'));
    const done = mk('button', 'solid', 'Refilled'), later = mk('button', 'alt', 'Remind tomorrow'); done.onclick = () => refilled(g); later.onclick = () => remindTomorrow(g); a.append(later, done); c.append(ci, tx, a); return c;
  }
  let notified = null;
  function render() {
    const d = A() && A().data(); if (!d) return; const t = A().today(), due = [];
    groups(d).forEach(g => { const i = info(g, t, d.taken); if (i.show) due.push([g, i]); });
    ['refillBox', 'refillBox2'].forEach(id => { const b = $(id); if (!b) return; b.replaceChildren(); b.hidden = !due.length; due.forEach(([g, i]) => b.append(card(g, i))); });
    notify(due, t);
  }

  // Notification (once per medicine per day, only if reminders are switched on). Buttons: Remind Tomorrow / Refilled.
  function notify(due, t) {
    const R = window.MMRem; if (!R || !R.prefs().on || !('Notification' in window) || Notification.permission !== 'granted') return;
    due.forEach(async ([g, i]) => {
      const k = 'mm_rf:' + A().userKey() + ':' + t + ':' + key(g.m); try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { return; }
      try { const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('MediMind — Refill reminder', { body: `${g.m.name}: ${i.out ? 'you have run out' : i.supply < 1 ? 'less than a day of pills left' : 'about ' + i.supply + ' day' + (i.supply > 1 ? 's' : '') + ' of pills left'}.`,
          tag: 'refill-' + key(g.m), icon: 'assets/icon-192.png', badge: 'assets/favicon.png', requireInteraction: true,
          actions: [{ action: 'rf-later', title: 'Remind Tomorrow' }, { action: 'rf-done', title: 'Refilled' }], data: { refill: key(g.m) } });
      } catch (e) {}
    });
  }
  function act(k, what) {                                                              // from a notification button
    const d = A() && A().data(), g = d && groups(d).find(x => key(x.m) === k); if (!g) return; if (what === 'rf-later') remindTomorrow(g); else refilled(g);
  }
  let pendingAct = new URLSearchParams(location.search).get('rf');
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const m = e.data || {}; if (m.type === 'refill') act(m.key, m.act); });
  document.addEventListener('mm:data', () => { render(); if (pendingAct) { const [w, k] = [pendingAct.slice(0, pendingAct.indexOf(':')), pendingAct.slice(pendingAct.indexOf(':') + 1)]; pendingAct = null; history.replaceState(history.state, '', location.pathname + location.hash); act(k, w); } });
  window.MMRefill = { info, tagText, key, dayFmt, groups, save };
})();
