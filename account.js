// Data rights (in Settings > Privacy and consent): download everything the person stored, or delete the account
// (calls the SQL function delete_my_account). Deleting is two steps: choose Delete, then type DELETE to confirm.
(function () {
  const $ = id => document.getElementById(id), say = t => $('acctMsg').textContent = t;
  const dlp = $('dlPanel'), dlClose = () => { dlp.hidden = true; $('dlData').setAttribute('aria-expanded', 'false'); };
  $('dlData').onclick = () => { say(''); if (!dlp.hidden) return dlClose(); if (!$('delPanel').hidden) $('delNo').click(); dlp.hidden = false; $('dlData').setAttribute('aria-expanded', 'true'); $('dlGo').focus({ preventScroll: true }); dlp.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  $('dlNo').onclick = () => { dlClose(); $('dlData').focus(); };
  $('dlGo').onclick = async () => {
    $('dlGo').disabled = true; const out = { exported_at: new Date().toISOString() };
    try {
      for (const t of ['medicines', 'dose_logs', 'allergies', 'emergency_contacts', 'health_profile', 'symptom_logs']) {
        const { data, error } = await db.from(t).select('*'); if (error) return say(friendly(error)); out[t] = data; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
      a.download = 'my-medimind-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      say('Your data was downloaded.'); dlClose();
    } finally { $('dlGo').disabled = false; } };
  const panel = $('delPanel'), box = $('delConfirm'), go = $('delGo');
  const close = () => { panel.hidden = true; box.value = ''; go.disabled = true; $('delAcct').setAttribute('aria-expanded', 'false'); };
  $('delAcct').onclick = () => { say(''); const open = panel.hidden; if (open) dlClose(); if (!open) return close(); panel.hidden = false; $('delAcct').setAttribute('aria-expanded', 'true'); box.focus({ preventScroll: true }); panel.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); };
  box.oninput = () => { go.disabled = box.value.trim() !== 'DELETE'; };
  box.onkeydown = e => { if (e.key === 'Enter' && !go.disabled) go.click(); };
  $('delNo').onclick = close;
  go.onclick = async () => {
    if (box.value.trim() !== 'DELETE') return;
    go.disabled = true; const { error } = await db.rpc('delete_my_account'); if (error) { go.disabled = false; return say(friendly(error)); }
    close(); await db.auth.signOut();
    document.getElementById('msg').textContent = 'Your account and all your data were deleted.'; };
})();
