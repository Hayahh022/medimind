// Preferences that follow the account, plus the settings-page controls for motion and consent.
// Only display and reminder choices are synced (stored in the login profile's metadata). Never medicines or health data.
(function () {
  const $ = id => document.getElementById(id), R = () => window.MMRem;
  const SKEYS = ['size', 'theme', 'cb', 'motion', 'grace', 'lang'], RKEYS = ['sound', 'vib', 'inapp', 'repeat', 'snooze', 'quiet', 'qs', 'qe'];   // 'on' (notifications) is per device
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => o && k in o).map(k => [k, o[k]]));
  const payload = () => ({ u: S.u || 0, S: pick(S, SKEYS), R: pick(R() ? R().prefs() : {}, RKEYS) });
  let timer = 0, who = null;

  // ----- switches on the settings page -----
  $('rMotion').onclick = () => { S.motion = reducedMotion() ? 'allow' : 'reduce'; saveSettings(); applySettings(); };
  const sw = () => $('pSync').setAttribute('aria-checked', String(S.sync !== false));
  $('pSync').onclick = () => { S.sync = S.sync === false; saveSettings(); sw(); if (S.sync) push(true); };
  sw();

  // ----- push to / pull from the account -----
  function push(now) {
    if (!who || S.sync === false) return; clearTimeout(timer);
    timer = setTimeout(() => { db.auth.updateUser({ data: { mm_prefs: payload() } }).catch(() => {}); }, now ? 0 : 1500);
  }
  document.addEventListener('mm:prefs', () => push());
  function pull(user) {
    const m = user.user_metadata || {}, r = m.mm_prefs;
    $('consentInfo').textContent = m.consent_at ? `You agreed to the privacy notice on ${new Date(m.consent_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}, and confirmed you are 18 or older.` : '';
    if (S.sync === false) return;
    if (r && (r.u || 0) > (S.u || 0)) {                                   // the account has newer choices: use them here
      Object.assign(S, r.S || {}); S.u = r.u; try { localStorage.setItem('mm', JSON.stringify(S)); } catch (e) {} applySettings(); if (R() && r.R) R().apply(r.R);
    } else if (!r || (r.u || 0) < (S.u || 0)) push(true);                 // this device has newer (or the account has none yet)
  }
  db.auth.onAuthStateChange((ev, sess) => {
    if (!sess) { who = null; return; }
    who = sess.user.id || 'u'; if (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') setTimeout(() => pull(sess.user), 400);
  });
})();
