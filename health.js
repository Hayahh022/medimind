// Health profile + PDF summary for a new doctor. The PDF is built in the browser; nothing is sent anywhere.
(function () {
  const $ = id => document.getElementById(id), say = t => $('hpMsg').textContent = t, pm = t => $('piMsg').textContent = t;
  const np = v => v == null || v === '' ? 'Not provided' : String(v);
  let prof = null, lists = { allergies: [], emergency_contacts: [] };
  window.dobProblem = v => {                                  // shared by sign-up and the profile
    if (!v) return 'Please enter your date of birth.'; const d = new Date(v + 'T00:00'), n = new Date();
    if (isNaN(d) || d > n) return 'Please enter a valid date of birth.'; const age = (n - d) / 31557600000;
    return age < 18 ? 'MediMind is for adults aged 18 or older. Please check the date of birth.' : age > 120 ? 'Please enter a valid date of birth.' : ''; };
  const mode = view => { $('piView').hidden = !view; $('hpForm').hidden = view; $('piEdit').hidden = !view; };
  function resetSave() { const b = $('hpSave'); b.className = 'solid'; b.textContent = 'Save'; b.disabled = false; }
  function renderView() {
    const p = prof || {}, tb = $('ptable'); tb.replaceChildren();
    const age = p.date_of_birth ? Math.floor((Date.now() - new Date(p.date_of_birth)) / 31557600000) : null;
    const al = lists.allergies.map(x => x.allergen + (x.reaction ? ' (' + x.reaction + ')' : '')).join(', '), ec = lists.emergency_contacts.map(x => x.name + ' ' + x.phone).join('; ');
    [['Patient name', p.full_name], ['Age', age], ['Date of birth', p.date_of_birth], ['Blood group', p.blood_group], ['Conditions and history', p.conditions], ['Allergies', al], ['Notes', p.struggles],
     ['Family contacts', ec], ['Record last updated', p.updated_at ? new Date(p.updated_at).toLocaleDateString() : null]]
      .forEach(([k, v]) => { const tr = tb.insertRow(), a = tr.insertCell(), b = tr.insertCell(); a.textContent = k; b.textContent = np(v); });
  }
  document.addEventListener('mm:list', e => { if (lists[e.detail.t]) { lists[e.detail.t] = e.detail.data; renderView(); } });
  db.auth.onAuthStateChange((_, s) => { if (s) { window.__meta = (s.user || {}).user_metadata || {}; fill(); } });
  async function fill() {
    const { data } = await db.from('health_profile').select('*').maybeSingle(); prof = data; const d = data || {}, meta = window.__meta || {};
    $('hpName').value = d.full_name || meta.full_name || ''; $('hpDob').value = d.date_of_birth || meta.dob || ''; $('hpBlood').value = d.blood_group || '';
    $('hpCond').value = d.conditions || ''; $('hpStruggle').value = d.struggles || ''; renderView(); resetSave(); mode(!!data);
  }
  $('piEdit').onclick = () => { resetSave(); pm(''); mode(false); $('hpName').focus(); };
  $('hpForm').onsubmit = async e => { e.preventDefault();
    if ($('hpDob').value) { const bad = window.dobProblem($('hpDob').value); if (bad) return pm(bad); }
    const b = $('hpSave'); b.disabled = true;
    const { error } = await db.from('health_profile').upsert({ full_name: $('hpName').value.trim(), date_of_birth: $('hpDob').value || null, blood_group: $('hpBlood').value,
      conditions: $('hpCond').value.trim(), struggles: $('hpStruggle').value.trim(), updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) { b.disabled = false; return pm(friendly(error) || 'Could not save. Please try again.'); }
    pm(''); b.textContent = '✓ Saved'; b.className = 'solid saved';       // colour change + one animation, then only "Edit" remains
    setTimeout(fill, 1200); };
  $('pdfForm').addEventListener('submit', e => e.preventDefault());
  $('pdfBtn').onclick = async () => {
    const { data: { session } } = await db.auth.getSession();       // re-check the password before data leaves the app
    if (!$('pdfPw').value) { $('pdfPw').focus(); return say('Please type your password first, then tap Download PDF.'); }
    const { error } = await db.auth.signInWithPassword({ email: session.user.email, password: $('pdfPw').value });
    if (error) return say('That password didn’t match. Please try again.');
    $('pdfPw').value = '';
    const [p, a, m, c] = await Promise.all(['health_profile', 'allergies', 'medicines', 'emergency_contacts'].map(t => db.from(t).select('*')));
    try { await MMLazy('jspdf'); } catch (e) { return say(e.message); }
    build(p.data[0] || {}, a.data || [], m.data || [], c.data || []);
    say('Your PDF was downloaded. Once you share it, it is no longer protected by MediMind.'); };
  function build(p, a, m, c) {                         // tabulated, botanical "Patient Information" PDF (plain jsPDF, no plugin)
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), X = 48, W = 499, inc = id => $(id).checked;
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));   // storybook colours, following the colour mode
    const [NAVY, BLUE, LIGHT, LINE, INK, MUTED, PAPER] = ({
      rg: ['#1B4260', '#9A5B00', '#E3EDF1', '#C3D3DC', '#1F2C36', '#56646E', '#FDF9EF'],
      by: ['#0A4646', '#A8324A', '#E1F0EE', '#BFD9D6', '#1D2E2E', '#536565', '#FDF9F4'],
      hc: ['#000000', '#000000', '#FFFFFF', '#000000', '#000000', '#000000', '#FFFFFF']
    }[document.body.dataset.cb] || ['#35491F', '#A8492A', '#EFEDD3', '#CFCBA6', '#23311C', '#575E45', '#FDF7EB']).map(rgb);
    const np = v => v == null || v === '' ? 'Not provided' : String(v), nm = np(p.full_name), date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    let y = 0;
    function band(first) {
      doc.setFillColor(...PAPER); doc.rect(0, 0, 595, 842, 'F');
      doc.setFillColor(...NAVY); doc.rect(0, 0, 595, first ? 96 : 34, 'F');
      if (first) { doc.setFillColor(...BLUE); doc.rect(0, 96, 595, 4, 'F');
        doc.setDrawColor(...LIGHT); doc.setFillColor(...LIGHT); doc.setLineWidth(1); doc.line(322, 72, 392, 30);   // leaf sprig
        [[336, 55, 9, 4], [343, 71, 4, 9], [355, 43, 9, 4], [364, 59, 4, 9], [376, 31, 9, 4], [384, 46, 4, 9], [396, 27, 6, 6]].forEach(e => doc.ellipse(...e, 'F')); doc.setTextColor(255, 255, 255); doc.setFont('times', 'bold'); doc.setFontSize(28); doc.text('MediMind', X, 52);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...LIGHT); doc.text('Patient Information Summary', X, 74); doc.setFontSize(9);
        doc.text('Generated ' + date, X + W, 52, { align: 'right' }); doc.text('Patient-reported information', X + W, 74, { align: 'right' }); y = 130; }
      else { doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('MediMind  |  Patient Information', X, 21); doc.setFont('helvetica', 'normal'); doc.text(nm, X + W, 21, { align: 'right' }); y = 62; }
    }
    const room = h => { if (y + h > 775) { doc.addPage(); band(false); } };
    const title = t => { room(110); y += 8; doc.setFont('times', 'bold'); doc.setFontSize(15); doc.setTextColor(...NAVY); doc.text(t, X, y + 12); y += 19;
      doc.setDrawColor(...BLUE); doc.setLineWidth(1.5); doc.line(X, y, X + W, y); doc.setLineWidth(.5); y += 8; };
    function table(head, rows, fr, boldFirst) {
      const cw = fr.map(f => f * W); let alt = false;
      const draw = (cells, header) => {
        doc.setFont('helvetica', header ? 'bold' : 'normal'); doc.setFontSize(10);
        const L = cells.map((t, i) => doc.splitTextToSize(String(t), cw[i] - 16)), h = Math.max(...L.map(l => l.length)) * 13 + 12; room(h);
        if (header) { doc.setFillColor(...NAVY); doc.rect(X, y, W, h, 'F'); doc.setTextColor(255, 255, 255); }
        else { alt = !alt; if (alt) { doc.setFillColor(...LIGHT); doc.rect(X, y, W, h, 'F'); } doc.setTextColor(...INK); }
        doc.setDrawColor(...LINE); doc.rect(X, y, W, h); let x = X;
        L.forEach((l, i) => { doc.setFont('helvetica', header || (boldFirst && i === 0) ? 'bold' : 'normal'); doc.text(l, x + 8, y + 17); x += cw[i]; if (i < L.length - 1) doc.line(x, y, x, y + h); }); y += h; };
      draw(head, true); (rows.length ? rows : [['None recorded', ...head.slice(1).map(() => '')]]).forEach(r => draw(r)); y += 6;
    }
    band(true);
    const age = p.date_of_birth ? Math.floor((Date.now() - new Date(p.date_of_birth)) / 31557600000) : null;
    title('Patient details');
    table(['Field', 'Information'], [['Patient name', nm], ['Age', np(age)], ['Date of birth', np(p.date_of_birth)], ['Blood group', np(p.blood_group)],
      ['Record last updated', p.updated_at ? new Date(p.updated_at).toLocaleDateString() : 'Not provided']], [.34, .66], true);
    if (inc('xAll')) { title('Allergies'); table(['Allergen', 'Reaction'], a.map(x => [x.allergen, np(x.reaction)]), [.4, .6]); }
    if (inc('xCond')) { title('Medical history'); table(['Field', 'Information'], [['Conditions and history', np(p.conditions)], ['Notes', np(p.struggles)]], [.34, .66], true); }
    if (inc('xMed')) { title('Current medications'); const g = {};
      m.forEach(x => { const k = x.name + '|' + (x.dose || ''); (g[k] = g[k] || []).push(x.time.slice(0, 5)); });
      const fq = n => n === 1 ? 'Once daily' : n === 2 ? 'Twice daily' : n === 3 ? 'Three times daily' : n + ' times daily';
      table(['Medicine', 'Prescribed dosage', 'Frequency', 'Times'], Object.entries(g).map(([k, t]) => { const [n, d] = k.split('|'); return [n, np(d), fq(t.length), t.sort().join(', ')]; }), [.28, .2, .22, .3]); }
    if (inc('xCon')) { title('Family contacts'); table(['Name', 'Phone'], MMEmg.family(c.data || c).map(x => [x.name, x.phone]), [.5, .5]); }
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setDrawColor(...LINE); doc.line(X, 800, X + W, 800); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
      doc.text('Patient-reported information, not a medical record. Created with MediMind.', X, 814); doc.text(`Page ${i} of ${pages}`, X + W, 814, { align: 'right' }); }
    doc.save('patient-information.pdf');
  }
})();
