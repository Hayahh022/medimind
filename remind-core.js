// Reminder rules shared by the service worker (sw.js) and the page. Pure functions: easy to test, one source of truth.
(function (g) {
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), dayOf = d => d.toLocaleDateString('en-CA');
  const BODY = 'It’s time for your scheduled medicine. Have you taken it?', TITLE = 'MediMind — Medication Reminder';
  // How often: no repeat_unit = every day. Dates are 'YYYY-MM-DD'.
  const num = s => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5, wd = n => (n + 4) % 7;
  function due(m, day) {
    const u = m.repeat_unit, s = m.repeat_start; if (!u || !s) return true; if (day < s) return false;
    const a = num(s), b = num(day), every = m.repeat_every || 1;
    if (u === 'day') return (b - a) % every === 0;
    if (u === 'week') { const days = m.repeat_days && m.repeat_days.length ? m.repeat_days : [wd(a)], mon = n => n - (wd(n) + 6) % 7;
      return days.includes(wd(b)) && ((mon(b) - mon(a)) / 7) % every === 0; }
    const months = (day.slice(0, 4) - s.slice(0, 4)) * 12 + (day.slice(5, 7) - s.slice(5, 7)), last = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
    return months % every === 0 && +day.slice(8) === Math.min(+s.slice(8), last);   // 29th-31st use the month's last day
  }
  const plus = (d, n) => new Date((num(d) + n) * 864e5).toISOString().slice(0, 10);
  function next(m, from, count) { const out = []; for (let i = 0; out.length < count && i < 4000; i++) { const d = plus(from, i); if (due(m, d)) out.push(d); } return out; }
  function label(m) {
    const u = m.repeat_unit, n = m.repeat_every || 1; if (!u) return 'Every day';
    if (u === 'day') return n === 2 ? 'Alternate days' : `Every ${n} days`;
    const base = n === 1 ? (u === 'week' ? 'Weekly' : 'Monthly') : `Every ${n} ${u}s`;
    return u === 'week' && m.repeat_days && m.repeat_days.length ? `${base}: ${m.repeat_days.map(i => 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[i]).join(', ')}` : base;
  }
  function inQuiet(p, d) {
    if (!p.quiet) return false; const n = d.getHours() * 60 + d.getMinutes(), s = mins(p.qs || '22:00'), e = mins(p.qe || '07:00');
    return s === e ? false : s < e ? n >= s && n < e : n >= s || n < e;
  }
  // st: { day, meds:[{id,name,dose,time}], taken:[id], prefs, snoozes:{id:{day,until}}, sent:{id:{day,last,n}} }
  // Returns the doses to notify about right now and updates st.sent. The caller decides whether to commit it.
  function plan(st, now) {
    const d = new Date(now), day = dayOf(d), out = [], p = st.prefs || {}; if (!p.on) return out;
    const taken = new Set(st.day === day ? st.taken : []), nowM = d.getHours() * 60 + d.getMinutes(); st.sent = st.sent || {};
    (st.meds || []).forEach(m => {
      if (taken.has(m.id) || !due(m, day)) return; const late = nowM - mins(m.time); if (late < 0 || late > 240) return;   // not yet due, or older than 4 h (stays pending inside MediMind)
      const sn = (st.snoozes || {})[m.id], snooze = sn && sn.day === day ? sn.until : 0; if (snooze && now < snooze) return;
      let rec = st.sent[m.id]; if (rec && rec.day !== day) rec = null; const quiet = inQuiet(p, d); let fire = false;
      if (!rec) fire = true;                                                         // the first reminder at the scheduled time
      else if (!quiet && snooze && snooze > rec.last) fire = true;                    // a snooze has ended
      else if (!quiet && p.repeat > 0 && now - rec.last >= p.repeat * 60000 && rec.n < 8) fire = true;   // gentle repeat, capped
      if (fire) { st.sent[m.id] = { day, last: now, n: rec ? rec.n + 1 : 0 }; out.push(m); }
    });
    return out;
  }
  function opts(m, p) {
    const t = new Date(); const [h, mi] = m.time.split(':'); t.setHours(+h, +mi);
    return { body: `${m.name}${m.dose ? ' ' + m.dose : ''} · ${t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}\n${BODY}`, tag: 'dose-' + m.id, renotify: true, requireInteraction: true,
      icon: 'assets/icon-192.png', badge: 'assets/favicon.png', silent: p.sound === false, vibrate: p.vib === false || p.sound === false ? undefined : [200, 100, 200],
      actions: [{ action: 'take', title: 'Take Now' }, { action: 'snooze', title: 'Remind Me Later' }], data: { id: m.id } };
  }
  g.MMCore = { due, next, label, plan, opts, inQuiet, TITLE, BODY };
})(typeof self !== 'undefined' ? self : window);
