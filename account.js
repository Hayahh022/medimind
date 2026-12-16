// Data rights: download everything the user stored, or delete the account (calls the SQL function delete_my_account).
(function () {
  const $ = id => document.getElementById(id), say = t => $('acctMsg').textContent = t;
  $('dlData').onclick = async () => {
    const out = { exported_at: new Date().toISOString() };
    for (const t of ['medicines', 'dose_logs', 'allergies', 'emergency_contacts', 'health_profile', 'symptom_logs']) {
      const { data, error } = await db.from(t).select('*'); if (error) return say(error.message); out[t] = data; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = 'my-medimind-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('Your data was downloaded.'); };
  $('delAcct').onclick = async () => {
    if ($('delConfirm').value.trim() !== 'DELETE') return say('Type DELETE in the box to confirm.');
    const { error } = await db.rpc('delete_my_account'); if (error) return say(error.message);
    await db.auth.signOut(); $('delConfirm').value = '';
    document.getElementById('msg').textContent = 'Your account and all your data were deleted.'; };
})();
