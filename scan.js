// Prescription scan: photo -> OCR (on this device) -> parser -> user reviews and confirms -> save.
(function () {
  const $ = id => document.getElementById(id);
  const say = t => $('scanStatus').textContent = t;
  function close() {                                   // OK: clear the finished scan and shut the panel
    ['scanImg', 'scanEnhImg'].forEach(id => { $(id).hidden = true; $(id).removeAttribute('src'); });
    $('scanRows').replaceChildren(); $('scanAdd').hidden = $('scanOk').hidden = true; say('');
    $('scanCard').hidden = true; $('scanToggle').setAttribute('aria-expanded', 'false');
  }
  $('scanOk').onclick = close;
  async function handle(f) {
    if (!f) return;
    $('scanOk').hidden = true;
    $('scanImg').src = URL.createObjectURL(f); $('scanImg').hidden = false;
    $('scanRows').replaceChildren(); $('scanAdd').hidden = true;
    say('Reading your prescription… this stays on your device.');
    try {
      let input = f; $('scanEnhImg').hidden = true;
      if ($('scanEnh').checked) {                       // OpenCV clean-up first; if it cannot load, read the original photo
        try { say('Cleaning up the photo…'); const c = await MMPrep.enhance(f); input = c; $('scanEnhImg').src = c.toDataURL(); $('scanEnhImg').hidden = false; }
        catch (x) { say('Could not enhance the photo, reading the original instead…'); } }
      say('Reading your prescription… this stays on your device.');
      await MMLazy('tesseract'); const { data } = await Tesseract.recognize(input, 'eng');
      const items = MMParse.parse(data.text);
      if (!items.length) return say('We couldn’t find any medicines. Try a clearer photo, or add them by hand.');
      items.forEach(it => $('scanRows').append(row(it))); $('scanAdd').hidden = false;
      say('Please check each medicine. Nothing is saved until you confirm it. Ask your pharmacist if unsure.');
    } catch (x) { say('We couldn’t read that photo. Try better light, or add medicines by hand.'); }
    finally { $('scanOk').hidden = false; }
  }
  // "Take a photo". Phones open their own camera app. Computers have no such app, so a small camera window opens (and asks permission once).
  let stream = null, camOpener = null;
  const camStop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('camV').srcObject = null; };
  const camClose = () => { camStop(); $('cam').hidden = true; document.removeEventListener('keydown', camKey); if (camOpener && camOpener.focus) camOpener.focus(); };
  const camKey = e => { if (e.key === 'Escape') camClose(); };
  async function camOpen() {
    camOpener = document.activeElement; const msg = $('camMsg'), snap = $('camSnap'); snap.disabled = true; msg.textContent = 'Starting the camera…'; $('cam').hidden = false; document.addEventListener('keydown', camKey); $('camNo').focus();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      const v = $('camV'); v.srcObject = stream; await v.play().catch(() => {});
      msg.textContent = 'Hold the prescription flat, in good light, then tap Take photo.'; snap.disabled = false; snap.focus();
    } catch (e) {
      msg.textContent = e && e.name === 'NotAllowedError' ? 'The camera is blocked. Click the camera or lock icon next to the web address, allow the camera, then try again. Or close this and choose a file instead.'
        : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'No camera was found on this device. Close this and choose a file instead.' : 'The camera could not start. It may be in use by another app. Close this and choose a file instead.'; }
  }
  $('camSnap').onclick = () => { const v = $('camV'); if (!v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(b => { camClose(); if (b) handle(new File([b], 'prescription.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', .92); };
  $('camX').onclick = $('camNo').onclick = $('camScrim').onclick = camClose;
  $('scanCamBtn').onclick = () => { if (matchMedia('(pointer:coarse)').matches || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) $('scanCam').click(); else camOpen(); };
  $('scanFileBtn').onclick = () => $('scanFile').click();     // "Choose a file": opens the file browser
  [$('scanCam'), $('scanFile')].forEach(i => i.onchange = () => { const f = i.files[0]; i.value = ''; handle(f); });
  function row(it) {                                   // one editable card per detected medicine
    const d = document.createElement('div'); d.className = 'scanrow';
    const mk = (ph, v) => { const i = document.createElement('input'); i.placeholder = ph; i.value = v; i.setAttribute('aria-label', ph); return i; };
    const n = mk('Name', it.name), g = mk('Dose', it.dose), f = document.createElement('select');
    f.setAttribute('aria-label', 'How often');
    ['Once daily', 'Twice daily', 'Three times daily', 'Four times daily'].forEach((t, k) => f.add(new Option(t, k + 1)));
    f.value = it.perDay;
    const tm = document.createElement('span'); tm.className = 'times';
    const setT = () => { tm.replaceChildren(); MMParse.times(+f.value, it.night).forEach(t => {
      const i = document.createElement('input'); i.type = 'time'; i.value = t; i.setAttribute('aria-label', 'Time'); tm.append(i); }); };
    f.onchange = setT; setT();
    const ok = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox';
    ok.append(c, ' I checked this is correct');
    d.append(n, g, f, tm, ok);
    if (!it.certain) { const w = document.createElement('p'); w.textContent = '⚠ We couldn’t read how often. Please check it.'; d.prepend(w); }
    d._get = () => ({ ok: c.checked, name: n.value.trim(), dose: g.value.trim(),
                      times: [...tm.querySelectorAll('input')].map(i => i.value).filter(Boolean) });
    return d;
  }
  $('scanAdd').onclick = async () => {                 // only ticked rows are saved
    const rows = [...document.querySelectorAll('.scanrow')].map(r => r._get()).filter(x => x.ok && x.name && x.times.length);
    if (!rows.length) return say('Tick “I checked this is correct” on the medicines you want to add.');
    if (!await allergyOk(rows.map(x => x.name))) return;
    const ins = rows.flatMap(x => x.times.map(t => ({ name: x.name, dose: x.dose, time: t })));
    const { error } = await db.from('medicines').insert(ins);
    if (error) return say(friendly(error));
    $('scanRows').replaceChildren(); $('scanAdd').hidden = true; say(`Added ${rows.length} medicine(s) to your schedule.`); load();
  };
})();
