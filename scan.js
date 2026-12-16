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
      const { data } = await Tesseract.recognize(input, 'eng');
      const items = MMParse.parse(data.text);
      if (!items.length) return say('We couldn’t find any medicines. Try a clearer photo, or add them by hand.');
      items.forEach(it => $('scanRows').append(row(it))); $('scanAdd').hidden = false;
      say('Please check each medicine. Nothing is saved until you confirm it. Ask your pharmacist if unsure.');
    } catch (x) { say('We couldn’t read that photo. Try better light, or add medicines by hand.'); }
    finally { $('scanOk').hidden = false; }
  }
  $('scanCamBtn').onclick = () => $('scanCam').click();       // "Take a photo": opens the camera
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
    const ins = rows.flatMap(x => x.times.map(t => ({ name: x.name, dose: x.dose, time: t })));
    const { error } = await db.from('medicines').insert(ins);
    if (error) return say(error.message);
    $('scanRows').replaceChildren(); $('scanAdd').hidden = true; say(`Added ${rows.length} medicine(s) to your schedule.`); load();
  };
})();
