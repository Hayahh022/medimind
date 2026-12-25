// Behaviour for the first page, log in and create account. Shared by the lab and the real app. No network, nothing stored.
(function () {
  const $ = id => document.getElementById(id), Q = (s, r) => [...(r || document).querySelectorAll(s)];
  const calm = () => (typeof reducedMotion === 'function' ? reducedMotion() : matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---- log in and create account flow over the hero box; the picture never leaves it ----
  const hero = Q('.hero')[0], flow = $('flow'), words = Q('.heroTxt')[0];
  function stage(v) {
    document.body.dataset.view = v;
    if (!hero || !flow) return;
    const open = v === 'login' || v === 'register', was = hero.classList.contains('open');
    if (open) Q('[data-f]', flow).forEach(x => x.hidden = x.dataset.f !== v);   // when closing, keep the form until it has slid away
    hero.classList.toggle('open', open); hero.classList.toggle('reg', v === 'register' || (!open && hero.classList.contains('reg')));
    flow.inert = !open; words.inert = open;
    if (open) { const h = flow.querySelector('[data-f="' + v + '"] h2'); flow.querySelector('.flowIn').scrollTop = 0; setTimeout(() => h.focus({ preventScroll: true }), 60); }
    else if (was) { const b = $('enter'); if (b) b.focus({ preventScroll: true }); }
  }
  window.addEventListener('mm:view', e => stage(e.detail));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && hero && hero.classList.contains('open')) flow.querySelector('.flowX').click(); });

  // ---- bento pictures play once when they scroll into view ----
  const rv = Q('.b-ref,.b-sym,.b-scn');
  rv.forEach(e => e.classList.add('rv'));
  if ('IntersectionObserver' in window && !calm()) {
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: .35 });
    rv.forEach(e => io.observe(e));
  } else rv.forEach(e => e.classList.add('in'));

  // ---- letter roll: on every "Get started" button (hover or keyboard), and once on the big logo at the very first visit ----
  Q('#hdrStart,#enter,#enter2').forEach(b => {
    const en = b.textContent.trim(); let text = '';
    const build = () => {
    const next = window.MMi18n ? MMi18n.tr(en) : en; if (next === text) return; text = next;
    const line = document.createElement('span');
    if (text !== en && !/^[\x20-\x7E]+$/.test(text)) { b.setAttribute('aria-label', text); b.textContent = text; return; }   // Indic scripts are not split into letters
    line.className = 'roll'; line.setAttribute('aria-hidden', 'true'); b.setAttribute('aria-label', text);
    [...text].forEach((c, i) => { const s = document.createElement('span'), t = document.createElement('span'); s.className = 'ch'; t.textContent = t.dataset.c = c; t.style.setProperty('--i', i); s.append(t); line.append(s); });
    b.textContent = ''; line.dataset.nt = ''; b.append(line);
    };
    build(); document.addEventListener('mm:applied', () => setTimeout(build));
    let busy = false;
    const play = () => { if (busy || calm()) return; busy = true; b.classList.add('rolling'); setTimeout(() => { b.classList.remove('rolling'); busy = false; }, 500 + 30 * text.length); };
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') play(); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) play(); });
  });

  // where each shape sits in the 560 x 140 logo: the pulse "M" (its tail runs under the e), then e d i m i n d
  const GLYPHS = ['0 0,149 0,149 112,197 112,197 140,0 140'].concat([[149, 210], [210, 276], [276, 308], [308, 410], [410, 436], [436, 498], [498, 560]].map(([a, z]) => a + ' 0,' + z + ' 0,' + z + ' 112,' + a + ' 112'));
  async function rollLogo() {
    const h = Q('.hlogo')[0], KEY = 'mmlab-logo-rolled';
    if (!h || calm() || document.body.dataset.view !== 'landing') return;
    try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
    const img = Q('img', h).find(x => getComputedStyle(x).display !== 'none');
    try { await img.decode(); } catch (e) { return; }
    const box = document.createElement('span'); box.className = 'logoRoll'; box.setAttribute('aria-hidden', 'true');
    Object.assign(box.style, { left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: img.offsetWidth + 'px', height: img.offsetHeight + 'px' });
    GLYPHS.forEach((pts, i) => {
      const win = document.createElement('span');
      win.style.clipPath = 'polygon(' + pts.split(',').map(p => { const [x, y] = p.split(' '); return x / 5.6 + '% ' + y / 1.4 + '%'; }).join(',') + ')';
      for (let n = 0; n < 2; n++) { const c = new Image(); c.src = img.src; c.alt = ''; c.style.setProperty('--i', i); win.append(c); }
      box.append(win);
    });
    setTimeout(() => {
      h.append(box); h.classList.add('rolling');
      setTimeout(() => { h.classList.remove('rolling'); box.remove(); try { localStorage.setItem(KEY, '1'); } catch (e) {} }, 1700);
    }, 500);
  }
  window.addEventListener('load', rollLogo);

  // ---- steps and privacy files: hover, tap or keyboard opens one; the last one opened stays open ----
  ['.steps li', '.files li'].forEach(sel => {
    const items = Q(sel);
    let wait;
    const openOne = li => items.forEach(x => { x.classList.toggle('on', x === li); x.querySelector('button').setAttribute('aria-expanded', String(x === li)); });
    items.forEach(li => {
      li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') wait = setTimeout(() => openOne(li), 140); });   // short pause: passing over doesn't flip it
      li.addEventListener('pointerleave', () => clearTimeout(wait));
      li.addEventListener('click', () => openOne(li));
      li.addEventListener('focusin', () => openOne(li));
    });
  });

  // ---- the "try it" demo ----
  const phone = Q('.phone')[0];
  if (phone) {
    const d = $('demoDate'); if (d) d.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const rows = Q('#doses li'), ring = $('demoRing'), cnt = $('demoCount'), done = $('demoDone');
    const paint = () => {
      const n = rows.filter(r => r.classList.contains('done')).length;
      ring.style.setProperty('--p', n / rows.length * 100); cnt.textContent = n + '/' + rows.length; ring.setAttribute('aria-label', n + ' of ' + rows.length + ' doses taken');
      const all = n === rows.length; phone.classList.toggle('all', all); done.textContent = all ? 'All of today’s doses are complete. Well done!' : '';
    };
    rows.forEach(r => { const b = r.querySelector('.tk'), s = b.querySelector('span');
      b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); r.classList.toggle('done', on); s.textContent = on ? 'Taken' : 'Mark taken'; paint(); };
      s.textContent = 'Mark taken'; });
    paint();
  }

  // ---- text size and language playground ----
  const sample = $('sample');
  if (sample) {
    const SZ = { s: '1.15rem', m: '1.5rem', l: '1.9rem', xl: '2.35rem' };
    const pick = (sel, attr, fn) => Q(sel).forEach(b => b.onclick = () => { Q(sel).forEach(x => x.setAttribute('aria-pressed', String(x === b))); fn(b.dataset[attr]); });
    pick('[data-sz]', 'sz', k => { sample.style.fontSize = SZ[k]; });
    pick('[data-lg]', 'lg', k => { Q('span', sample).forEach(t => t.classList.toggle('on', t.lang === k)); });
  }

  // ---- create account: password strength and "passwords match" hints (only visual help; the app still checks everything) ----
  const pw = $('rgPw'), pw2 = $('rgPw2'), meter = $('pwMeter'), hint = $('pwHint'), hint2 = $('pw2Hint');
  if (pw && meter) {
    const NAMES = ['', 'Too short', 'Okay', 'Good', 'Strong'];
    const score = p => { if (!p) return 0; if (p.length < 10) return 1; const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length, words = p.trim().split(/\s+/).length;
      if (p.length >= 16 && (kinds >= 3 || words >= 4)) return 4; if (p.length >= 12 && kinds >= 3) return 3; if (p.length >= 14 && words >= 3) return 3; return 2; };
    const chk = () => { const s = score(pw.value); meter.dataset.s = s;
      hint.className = 'hint' + (s >= 2 ? ' ok' : s === 1 ? ' no' : ''); hint.textContent = s ? 'Password strength: ' + NAMES[s] + '.' + (s === 1 ? ' Use at least 10 characters.' : s < 4 ? ' Longer is stronger.' : '') : 'Use at least 10 characters. A few random words work well.';
      if (pw2.value) match(); };
    const match = () => { if (!pw2.value) { hint2.textContent = ''; hint2.className = 'hint'; return; } const ok = pw.value === pw2.value; hint2.className = 'hint ' + (ok ? 'ok' : 'no'); hint2.textContent = ok ? 'Passwords match.' : 'Passwords don’t match yet.'; };
    pw.addEventListener('input', chk); pw2.addEventListener('input', match);
    // the app clears the form on log out: reset the hints too
    const f = $('rgForm'); if (f) f.addEventListener('reset', () => setTimeout(() => { meter.dataset.s = 0; hint.className = 'hint'; hint.textContent = 'Use at least 10 characters. A few random words work well.'; hint2.textContent = ''; hint2.className = 'hint'; }));
  }
})();
