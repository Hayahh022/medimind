// Contacts. Two kinds, kept apart:
//   Family contacts (Patient page): people your doctor can reach. They go into the PDF summary.
//   Emergency numbers (Emergency screen): ambulance, fire, police, hospital. Never shared in the PDF.
// Both live in the existing emergency_contacts table (name, phone). The kind and note ride inside the name column
// ("Name␟kind␟note"), so no database change is needed. Rows saved before this (no marker) count as family contacts.
(function () {
  const $ = id => document.getElementById(id), SEP = '\u241F';
  const COUNTRIES = {
    IN: { name: 'India', numbers: [
      { name: 'Ambulance', phone: '108', note: 'Free ambulance. Works in most states.' },
      { name: 'Fire', phone: '101', note: 'Fire brigade.' },
      { name: 'Police', phone: '100', note: 'Police control room.' },
      { name: 'Emergency helpline', phone: '112', note: 'One number for police, fire and ambulance.' }] },
    OTHER: { name: 'Other country', numbers: [{ name: 'Emergency number', phone: '112', note: 'Works from most mobile phones.' }] }
  };
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const ic = n => window.MMIcon ? MMIcon(n) : document.createTextNode('');
  const dial = p => 'tel:' + String(p).replace(/[^\d+*#]/g, '');
  const parse = r => { const [name, kind, note] = String(r.name || '').split(SEP); return { id: r.id, name: name || '', kind: kind === undefined || kind === 'family' ? 'family' : 'emergency', note: note || '', phone: r.phone || '' }; };
  const enc = (name, kind, note) => [name.trim(), kind, (note || '').trim()].join(SEP).replace(new RegExp(SEP + '$'), '');
  const family = rows => (rows || []).map(parse).filter(x => x.kind === 'family');
  window.MMEmg = { parse, family };
  const region = () => { let r = ''; try { if (/^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) r = 'IN'; else r = new Intl.Locale(navigator.language).maximize().region || ''; } catch (e) {} return r; };
  const country = () => COUNTRIES[region()] ? region() : (region() ? 'OTHER' : 'IN');
  const validPhone = v => (v.match(/\d/g) || []).length >= 3 && !/[^\d+\s()\-.*#]/.test(v);
  const uid = async () => { try { const { data } = await db.auth.getSession(); return data.session ? data.session.user.id : null; } catch (e) { return null; } };
  const ck = id => 'mm_emg:' + id;
  const wipe = () => { try { Object.keys(localStorage).filter(k => k.startsWith('mm_emg:')).forEach(k => localStorage.removeItem(k)); } catch (e) {} };
  let st = { id: null, rows: [], offline: false, editing: null }, opener = null;
  const emer = () => st.rows.filter(x => x.kind === 'emergency'), fam = () => st.rows.filter(x => x.kind === 'family');

  async function load() {
    st.id = await uid(); st.offline = false; if (!st.id) { st.rows = []; return; }
    const c = await db.from('emergency_contacts').select('*');
    if (c.error) { st.offline = true; try { const k = JSON.parse(localStorage.getItem(ck(st.id)) || 'null'); if (k) st.rows = k; } catch (e) {} return; }
    st.rows = (c.data || []).map(parse); try { localStorage.setItem(ck(st.id), JSON.stringify(st.rows)); } catch (e) {}
    announce(); await seed();
  }
  const announce = () => document.dispatchEvent(new CustomEvent('mm:list', { detail: { t: 'emergency_contacts', data: fam().map(x => ({ id: x.id, name: x.name, phone: x.phone })) } }));
  // First time only: add the local emergency numbers. They are normal contacts, so they can be edited or deleted.
  async function seed() {
    try {
      const { data } = await db.auth.getUser(), u = data && data.user; if (!u || (u.user_metadata || {}).mm_emg_seed2) return;
      const have = new Set(emer().map(x => x.phone)), add = COUNTRIES[country()].numbers.filter(n => !have.has(n.phone));
      if (add.length) { const { error } = await db.from('emergency_contacts').insert(add.map(n => ({ name: enc(n.name, 'emergency', n.note), phone: n.phone }))); if (error) return;
        const r = await db.from('emergency_contacts').select('*'); st.rows = (r.data || []).map(parse); try { localStorage.setItem(ck(st.id), JSON.stringify(st.rows)); } catch (e) {} }
      await db.auth.updateUser({ data: { mm_emg_seed2: true } });
    } catch (e) {}
  }
  const callBtn = (phone, label, big) => { const a = mk('a', 'callbtn' + (big ? ' big' : ''), ''); a.href = dial(phone); a.setAttribute('aria-label', 'Call ' + (label || phone) + ' on ' + phone); a.append(ic('phone'), mk('span', '', big ? 'Call ' + phone : 'Call')); return a; };
  const section = title => { const s = mk('section', 'emgs'); s.append(mk('h3', '', title)); return s; };
  const delAsk = c => MMApp.ask({ title: 'Delete this contact?', body: c.name + ' (' + c.phone + ') will be removed.', actions: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, cls: 'solid' }] });
  async function remove(c, after) { if (!(await delAsk(c))) return; const { error } = await db.from('emergency_contacts').delete().eq('id', c.id); if (error) return say(friendly(error)); await load(); after(); }
  const say = t => { const m = document.getElementById('emgMsg') || document.getElementById('famMsg'); if (m) m.textContent = t; };

  // ---------- Family contacts (Patient page) ----------
  function renderFamily() {
    const tb = $('famRows'); if (!tb) return; tb.replaceChildren(); const list = fam();
    const td = (tr, v, l) => { const c = tr.insertCell(); c.textContent = v; c.dataset.label = l; return c; };
    if (!list.length) { const c = tb.insertRow().insertCell(); c.colSpan = 3; c.textContent = st.offline ? 'Not available offline.' : 'Nothing added yet.'; return; }
    list.forEach(x => { const tr = tb.insertRow(); td(tr, x.name, 'Name'); const p = td(tr, '', 'Phone'), a = mk('a', '', x.phone); a.href = dial(x.phone); p.append(a);
      const act = tr.insertCell(), b = mk('button', 'ib alt', ''); b.type = 'button'; b.setAttribute('aria-label', 'Delete ' + x.name); b.append(ic('trash')); b.onclick = () => remove(x, renderFamily); act.append(b); });
  }
  function bindFamily() {
    const f = $('famForm'); if (!f) return;
    f.onsubmit = async e => { e.preventDefault(); const nm = f.elements.name.value, ph = f.elements.phone.value, m = $('famMsg'); m.textContent = '';
      if (!validPhone(ph)) { m.textContent = 'Please enter a valid phone number, using digits only.'; return; }
      const { error } = await db.from('emergency_contacts').insert({ name: enc(nm, 'family', ''), phone: ph.trim() }); if (error) { m.textContent = friendly(error); return; }
      f.reset(); await load(); renderFamily(); };
  }
  async function refresh() { await load(); renderFamily(); }

  // ---------- Emergency screen ----------
  function render() {
    const body = $('emgBody'), keep = body.scrollTop; body.replaceChildren(); const cc = COUNTRIES[country()];
    const top = mk('div', 'emgtop'); top.append(callBtn(cc.numbers[0].phone, cc.numbers[0].name, true));
    const last = cc.numbers[cc.numbers.length - 1]; if (last.phone !== cc.numbers[0].phone) { const b = callBtn(last.phone, last.name, true); b.classList.add('alt2'); top.append(b); }
    body.append(top, mk('p', 'emgnote', (country() === 'IN' ? '108 is the ambulance. 112 reaches police, fire and ambulance.' : '112 works from most mobile phones.') + ' Tap to call.'));
    if (st.offline) body.append(mk('p', 'emgoff', 'You are offline. Showing the details saved on this phone.'));
    if (!st.id) { const s = section('Your numbers'); s.append(mk('p', 'mu', 'Log in to see and add your own emergency numbers here.')); const b = mk('button', 'solid', 'Log in'); b.type = 'button'; b.onclick = () => { close(); MMApp.go('login'); }; s.append(b); body.append(s); return; }
    const es = section('Emergency numbers'); const list = emer();
    if (!list.length) es.append(mk('p', 'mu', 'No numbers yet. Add one below.'));
    list.forEach(c => { const card = mk('div', 'emgc'), tx = mk('div', 'tx'); tx.append(mk('b', '', c.name), mk('span', 'ph', c.phone)); if (c.note) tx.append(mk('small', 'mu', c.note));
      const acts = mk('div', 'emgact'), ed = mk('button', 'ib alt', ''); ed.type = 'button'; ed.setAttribute('aria-label', 'Edit ' + c.name); ed.append(ic('pencil')); ed.onclick = () => { st.editing = c.id; render(); $('ecName').focus(); };
      const rm = mk('button', 'ib alt', ''); rm.type = 'button'; rm.setAttribute('aria-label', 'Delete ' + c.name); rm.append(ic('trash')); rm.onclick = () => remove(c, render);
      acts.append(ed, rm); card.append(tx, callBtn(c.phone, c.name), acts); es.append(card); });
    body.append(es, form());
    const fl = fam(); if (fl.length) { const fs = section('Family'); fl.forEach(c => { const card = mk('div', 'emgc'), tx = mk('div', 'tx'); tx.append(mk('b', '', c.name), mk('span', 'ph', c.phone)); card.append(tx, callBtn(c.phone, c.name)); fs.append(card); }); fs.append(mk('p', 'mu emgsmall', 'Family contacts are managed on the Patient page.')); body.append(fs); }
    body.scrollTop = keep;
  }
  function form() {
    const ed = emer().find(c => c.id === st.editing) || null, f = mk('form', 'emgf');
    f.append(mk('h3', '', ed ? 'Edit emergency number' : 'Add an emergency number'));
    const lab = (t, el, id) => { const w = mk('div', 'emgfld'), l = mk('label', '', t); el.id = id; l.htmlFor = id; w.append(l, el); return w; };
    const nm = mk('input'); nm.required = true; nm.maxLength = 80; nm.autocomplete = 'off'; nm.placeholder = 'Name (hospital, ambulance…)';
    const ph = mk('input'); ph.required = true; ph.type = 'tel'; ph.inputMode = 'tel'; ph.maxLength = 20; ph.placeholder = 'Phone number'; ph.autocomplete = 'off';
    const nt = mk('input'); nt.maxLength = 120; nt.placeholder = 'Note (optional)'; nt.autocomplete = 'off';
    if (ed) { nm.value = ed.name; ph.value = ed.phone; nt.value = ed.note; }
    f.append(lab('Name', nm, 'ecName'), lab('Phone number', ph, 'ecPhone'), lab('Note', nt, 'ecNote'));
    const row = mk('div', 'pills'), sv = mk('button', 'solid', ed ? 'Save changes' : 'Add contact'); sv.type = 'submit'; row.append(sv);
    if (ed) { const cn = mk('button', 'alt', 'Cancel'); cn.type = 'button'; cn.onclick = () => { st.editing = null; render(); }; row.append(cn); }
    const m = mk('p', 'emgmsg'); m.id = 'emgMsg'; m.setAttribute('role', 'status'); f.append(row, m);
    f.onsubmit = async e => { e.preventDefault(); if (!validPhone(ph.value)) return say('Please enter a valid phone number, using digits only.');
      sv.disabled = true; const r = { name: enc(nm.value, 'emergency', nt.value), phone: ph.value.trim() };
      const { error } = ed ? await db.from('emergency_contacts').update(r).eq('id', ed.id) : await db.from('emergency_contacts').insert(r);
      sv.disabled = false; if (error) return say(friendly(error)); st.editing = null; await load(); render(); };
    return f;
  }
  const esc = e => { if (e.key === 'Escape' && !document.getElementById('dlg')) close(); };
  async function open() {
    opener = document.activeElement; const el = $('emg'); st.editing = null; el.classList.remove('out'); el.hidden = false; document.documentElement.classList.add('noscroll');
    document.addEventListener('keydown', esc); render(); $('emgClose').focus(); await load(); render();
  }
  function close() {
    const el = $('emg'); if (el.hidden) return; document.removeEventListener('keydown', esc); document.documentElement.classList.remove('noscroll');
    const done = () => { el.hidden = true; el.classList.remove('out'); if (opener && opener.focus) opener.focus(); };
    if (typeof reducedMotion === 'function' && reducedMotion()) done(); else { el.classList.add('out'); setTimeout(done, 240); }
  }
  $('emgClose').onclick = close; $('emgScrim').onclick = close; $('sos').onclick = open; bindFamily();
  document.addEventListener('click', e => { if (e.target.closest('[data-emg]')) open(); });
  document.addEventListener('mm:applied', () => { if (!$('emg').hidden) render(); });
  window.addEventListener('mm:view', e => { if (e.detail === 'health') refresh(); });
  if (typeof db !== 'undefined') db.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT') { wipe(); st = { id: null, rows: [], offline: false, editing: null }; renderFamily(); if (!$('emg').hidden) render(); } else if (ev === 'SIGNED_IN' && s) refresh(); });
})();
