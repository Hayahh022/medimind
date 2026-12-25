// SEC-9: live cross-user test against the real Supabase project, using two SYNTHETIC test accounts (never real people).
// Needs env: SUPABASE_URL SUPABASE_ANON_KEY TEST_EMAIL_A TEST_PASSWORD_A TEST_EMAIL_B TEST_PASSWORD_B  (Node 18+, no packages).
// The accounts must already exist and be confirmed (create them once in Supabase > Authentication > Users). Everything this test creates is deleted again.
const { SUPABASE_URL: U, SUPABASE_ANON_KEY: K, TEST_EMAIL_A, TEST_PASSWORD_A, TEST_EMAIL_B, TEST_PASSWORD_B } = process.env;
let fails = 0; const t = (n, ok) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + n); if (!ok) fails++; };
const login = async (email, password) => { const r = await fetch(U + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }); const j = await r.json(); if (!j.access_token) throw new Error('could not sign in ' + email); return { token: j.access_token, id: j.user.id }; };
const api = (who, path, o = {}) => fetch(U + path, { ...o, headers: { apikey: K, ...(who ? { authorization: 'Bearer ' + who.token } : {}), 'content-type': 'application/json', prefer: 'return=representation', ...(o.headers || {}) } });
const rows = async r => { try { const j = await r.json(); return Array.isArray(j) ? j : []; } catch { return []; } };
const TABLES = ['medicines', 'dose_logs', 'allergies', 'emergency_contacts', 'health_profile', 'symptom_logs', 'caregiver_links'];
const A = await login(TEST_EMAIL_A, TEST_PASSWORD_A), B = await login(TEST_EMAIL_B, TEST_PASSWORD_B);
if (A.id === B.id) throw new Error('A and B must be different accounts');
const made = [];
try {
  // A creates a medicine and an allergy (user_id comes from the token, not from us)
  const mr = await api(A, '/rest/v1/medicines', { method: 'POST', body: JSON.stringify({ name: 'Synthetic-Med-A', time: '08:00' }) }); const med = (await rows(mr))[0];
  t('A can create a medicine', !!med && med.user_id === A.id); if (med) made.push(['medicines', med.id]);
  const ar = await api(A, '/rest/v1/allergies', { method: 'POST', body: JSON.stringify({ allergen: 'Synthetic-Allergen-A' }) }); const al = (await rows(ar))[0]; if (al) made.push(['allergies', al.id]);
  // B reads/changes nothing of A's
  for (const tb of TABLES) { const r = await rows(await api(B, `/rest/v1/${tb}?select=*&limit=50`)); t(`B sees no rows of A in ${tb}`, !r.some(x => (x.user_id || x.patient_id) === A.id)); }
  const direct = await rows(await api(B, `/rest/v1/medicines?id=eq.${med.id}`)); t('B cannot fetch A\'s medicine even by its id', direct.length === 0);
  const up = await rows(await api(B, `/rest/v1/medicines?id=eq.${med.id}`, { method: 'PATCH', body: JSON.stringify({ name: 'HACKED' }) })); t('B cannot edit A\'s medicine', up.length === 0);
  const del = await rows(await api(B, `/rest/v1/allergies?id=eq.${al.id}`, { method: 'DELETE' })); t('B cannot delete A\'s allergy', del.length === 0);
  const ins = await api(B, '/rest/v1/medicines', { method: 'POST', body: JSON.stringify({ user_id: A.id, name: 'planted', time: '08:00' }) }); t('B cannot plant a medicine in A\'s account', ins.status >= 400);
  const dl = await api(B, '/rest/v1/dose_logs', { method: 'POST', body: JSON.stringify({ medicine_id: med.id, day: '2000-01-01' }) }); t('B cannot log a dose on A\'s medicine', dl.status >= 400);
  const check = await rows(await api(A, `/rest/v1/medicines?id=eq.${med.id}`)); t('A\'s medicine is unchanged', check[0]?.name === 'Synthetic-Med-A');
  // signed-out visitor
  for (const tb of TABLES) { const r = await api(null, `/rest/v1/${tb}?select=*&limit=5`); t(`signed-out visitor is refused on ${tb}`, r.status === 401 || r.status === 403 || (await rows(r)).length === 0); }
  // private storage
  const path = `${A.id}/test-${crypto.randomUUID()}.pdf`;
  const up1 = await fetch(`${U}/storage/v1/object/prescriptions/${path}`, { method: 'POST', headers: { apikey: K, authorization: 'Bearer ' + A.token, 'content-type': 'application/pdf' }, body: '%PDF-1.4 synthetic' }); t('A can upload to own folder', up1.ok);
  const up2 = await fetch(`${U}/storage/v1/object/prescriptions/${B.id}/planted.pdf`, { method: 'POST', headers: { apikey: K, authorization: 'Bearer ' + A.token, 'content-type': 'application/pdf' }, body: '%PDF-1.4' }); t('A cannot upload into B\'s folder', !up2.ok);
  const pub = await fetch(`${U}/storage/v1/object/public/prescriptions/${path}`); t('file has no public link', !pub.ok);
  const anon = await fetch(`${U}/storage/v1/object/prescriptions/${path}`, { headers: { apikey: K } }); t('signed-out visitor cannot download', !anon.ok);
  const bget = await fetch(`${U}/storage/v1/object/authenticated/prescriptions/${path}`, { headers: { apikey: K, authorization: 'Bearer ' + B.token } }); t('B cannot download A\'s file', !bget.ok);
  const bsign = await fetch(`${U}/storage/v1/object/sign/prescriptions/${path}`, { method: 'POST', headers: { apikey: K, authorization: 'Bearer ' + B.token, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) }); t('B cannot get a signed link to A\'s file', !bsign.ok);
  const asign = await fetch(`${U}/storage/v1/object/sign/prescriptions/${path}`, { method: 'POST', headers: { apikey: K, authorization: 'Bearer ' + A.token, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) }); t('A can get a signed link to own file', asign.ok);
  await fetch(`${U}/storage/v1/object/prescriptions/${path}`, { method: 'DELETE', headers: { apikey: K, authorization: 'Bearer ' + A.token } });
  // caregiver: share, read-only, revoke
  await api(A, '/rest/v1/rpc/share_with_caregiver', { method: 'POST', body: JSON.stringify({ p_email: TEST_EMAIL_B }) });
  const seen = await rows(await api(B, `/rest/v1/medicines?id=eq.${med.id}`)); t('after A shares, caregiver B can read A\'s medicine', seen.length === 1);
  const w = await rows(await api(B, `/rest/v1/medicines?id=eq.${med.id}`, { method: 'PATCH', body: JSON.stringify({ name: 'HACKED' }) })); t('caregiver B still cannot edit', w.length === 0);
  await api(A, `/rest/v1/caregiver_links?caregiver_id=eq.${B.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'revoked' }) });
  const gone = await rows(await api(B, `/rest/v1/medicines?id=eq.${med.id}`)); t('after A revokes, B reads nothing', gone.length === 0);
} finally {
  await api(A, `/rest/v1/caregiver_links?patient_id=eq.${A.id}`, { method: 'DELETE' });
  for (const [tb, id] of made) await api(A, `/rest/v1/${tb}?id=eq.${id}`, { method: 'DELETE' });
}
console.log(fails ? `\n${fails} cross-user check(s) FAILED: do NOT release.` : '\nAll cross-user checks passed.'); process.exit(fails ? 1 : 0);
