// MediMind hero: a storybook illustration that breathes.
// The picture is one still image. A small WebGL shader bends it gently, using two mask images that say where the hair,
// the leaves, the shoulders and the breeze lines are. A second canvas draws a few drifting leaves and specks on top.
// No network, nothing stored. Without WebGL, or with "reduce motion" on, the still picture is shown.
// Public API: window.MMScene = { layout(), watch() }   (hero.js moves the scene between the hero and the log in / sign up panels)
(function () {
  'use strict';
  const ART = window.MM_ART, root = document.getElementById('scene');
  if (!ART || !root) return;
  const gl = root.querySelector('canvas.gl'), fx = root.querySelector('canvas.fx');
  const cue = document.querySelector('.breathcue'), dot = cue && cue.querySelector('.bc-dot');
  const BREATH = 8;                                   // seconds for one full breath
  const W = ART.w, H = ART.h;
  const isDark = () => document.body.dataset.theme === 'dark';
  const calm = () => typeof reducedMotion === 'function' ? reducedMotion() : matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- breathing curve: in 3.6s, rest 0.4s, out 4s ----------
  const ease = x => .5 - .5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  function breath(t) {
    const u = t % BREATH;
    if (u < 3.6) return ease(u / 3.6);
    if (u < 4) return 1;
    return 1 - ease((u - 4) / 4);
  }
  const phase = t => { const u = t % BREATH; return u < 3.6 ? 'in' : u < 4 ? 'hold' : 'out'; };

  // ---------- WebGL ----------
  let G = null, uT, uB, UL = [];
  function setTheme(g) { const o = isDark() ? 3 : 0; UL.forEach((u, i) => g.uniform1i(u, o + i)); }
  const VS = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;uniform sampler2D T,M1,M2;uniform float t,b;const vec2 S=vec2(${W}.,${H}.);
void main(){
  vec2 p=v*S;vec4 a=texture2D(M1,v),c=texture2D(M2,v);vec2 d=vec2(0.);
  float ph=t*.9-p.y*.011+p.x*.003;
  d+=a.r*vec2(15.*sin(ph)+5.*sin(t*2.1-p.y*.02),4.5*cos(ph));                       // hair
  d+=a.g*vec2(12.*sin(t*.75+p.x*.004+p.y*.002),4.*cos(t*.75+p.x*.004));             // leaves, one rhythm
  d+=a.b*vec2(12.*sin(t*.62+1.7+p.x*.003-p.y*.002),4.*cos(t*.62+1.7+p.y*.004));     // leaves, another
  d+=c.g*vec2(9.*sin(t*.6+p.x*.01),15.*sin(t*.5+p.x*.013+1.));                      // small floating leaves
  d+=c.b*vec2(9.*sin(t*.8-p.y*.03+p.x*.01),5.*cos(t*.7+p.x*.02));                   // breeze lines
  float body=max(c.r,a.r*.8), lift=smoothstep(830.,540.,p.y);                         // breath: waist stays still
  d+=body*b*vec2((p.x-697.)*.055*exp(-pow((p.y-630.)/120.,2.)),-24.*lift);            // chest opens, shoulders and head rise
  d+=(a.g+a.b)*b*9.*normalize(p-vec2(697.,700.));                                     // leaves open with her
  // pill, clock and calendar bubbles drift on their own
  {float w=1.-smoothstep(74.,122.,distance(p,vec2(390.,383.)));d=mix(d,vec2(9.*sin(t*.9+0.0),15.*sin(t*1.2+0.0)),w);}
  {float w=1.-smoothstep(74.,122.,distance(p,vec2(1055.,320.)));d=mix(d,vec2(9.*sin(t*.9+2.1),15.*sin(t*1.2+2.1)),w);}
  {float w=1.-smoothstep(74.,122.,distance(p,vec2(1233.,582.)));d=mix(d,vec2(9.*sin(t*.9+4.2),15.*sin(t*1.2+4.2)),w);}
  vec3 col=texture2D(T,(p-d)/S).rgb;
  vec2 q=(p-vec2(700.,660.))/vec2(250.,200.);
  col+=vec3(.95,.82,.45)*.09*b*exp(-dot(q,q));                                      // a faint warmth at the chest on each in-breath
  float ring=(distance(p,vec2(697.,600.))-(220.+260.*b))/55.;                          // soft halo widening on the in-breath
  col+=vec3(.55,.75,1.)*.17*b*exp(-ring*ring)*(1.-clamp(c.r+a.r,0.,1.));
  gl_FragColor=vec4(col,1.);
}`;
  function mkTex(g, unit, im) {
    const x = g.createTexture(); g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, x);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, im);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  }
  function initGL(imgs) {
    const g = gl.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!g) return false;
    const sh = (ty, src) => { const s = g.createShader(ty); g.shaderSource(s, src); g.compileShader(s); return g.getShaderParameter(s, g.COMPILE_STATUS) ? s : null; };
    const vs = sh(g.VERTEX_SHADER, VS), fs = sh(g.FRAGMENT_SHADER, FS); if (!vs || !fs) return false;
    const pr = g.createProgram(); g.attachShader(pr, vs); g.attachShader(pr, fs); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) return false;
    g.useProgram(pr);
    const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(pr, 'a'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    imgs.forEach((im, i) => mkTex(g, i, im));                       // units 0-2 light picture + masks, 3-5 dark
    UL = ['T', 'M1', 'M2'].map(n => g.getUniformLocation(pr, n)); setTheme(g);
    uT = g.getUniformLocation(pr, 't'); uB = g.getUniformLocation(pr, 'b');
    gl.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; gl.hidden = true; });
    G = g; return true;
  }

  // ---------- drifting leaves and specks (2D canvas on top) ----------
  const R = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const LEAFCOL = ['#668BBB', '#88A5CC', '#9DB7D9', '#4D79B2'];
  const leaves = [];
  for (let i = 0; i < 7; i++) {
    const left = i < 3;
    leaves.push({
      x0: left ? -30 + R() * 90 : 860 + R() * 140, y0: left ? 70 + R() * 190 : 40 + R() * 150,
      dx: left ? 480 + R() * 70 : 420 + R() * 80, dy: left ? 70 + R() * 110 : 120 + R() * 260,
      sz: 13 + R() * 11, per: 22 + R() * 14, off: R() * 40, sw: 22 + R() * 26, sp: 1 + R() * 1.6, r0: R() * 6, col: LEAFCOL[i % 4]
    });
  }
  const specks = [];
  for (let i = 0; i < 22; i++) {
    const k = R();
    specks.push({ x: 60 + R() * 1240, y: 120 + R() * 900, r: 2 + R() * 3.2, sp: 14 + R() * 18, per: 6 + R() * 7, off: R() * 20,
      col: k < .4 ? '111,156,214' : k < .75 ? '255,252,236' : '150,185,230', a: .55 + R() * .35 });
  }
  const keepOut = (x, y) => x > 540 && x < 830 && y > 210 && y < 540;          // never over her face
  function drawFX(t) {
    const w = fx.width, h = fx.height, s = w / W, c = fx.getContext('2d');
    c.clearRect(0, 0, w, h);
    for (const l of leaves) {
      const u = ((t + l.off) % l.per) / l.per, env = Math.sin(Math.PI * u) ** .8;
      const x = l.x0 + l.dx * u + Math.sin(u * 6.28 * l.sp) * l.sw, y = l.y0 + l.dy * u + Math.cos(u * 6.28 * l.sp * .8) * l.sw * .5;
      if (keepOut(x, y)) continue;
      c.save(); c.translate(x * s, y * s); c.rotate(l.r0 + Math.sin(u * 6.28 * l.sp) * .9 + u * 2.4); c.globalAlpha = env * .92;
      const z = l.sz * s * 1.1; c.fillStyle = l.col; c.beginPath(); c.moveTo(0, -z);
      c.bezierCurveTo(z * .78, -z * .5, z * .62, z * .5, 0, z); c.bezierCurveTo(-z * .62, z * .5, -z * .78, -z * .5, 0, -z); c.fill();
      c.globalAlpha = env * .55; c.strokeStyle = 'rgba(250,251,253,.9)'; c.lineWidth = Math.max(1, z * .07); c.beginPath(); c.moveTo(0, -z * .88); c.lineTo(0, z * .92); c.stroke(); c.restore();
    }
    for (const p of specks) {
      const u = ((t + p.off) % p.per) / p.per, env = Math.sin(Math.PI * u) ** 1.5;
      const x = p.x + Math.sin(u * 9 + p.off) * 18 + u * 40, y = p.y - p.sp * (u * p.per) * .35;
      if (keepOut(x, y)) continue;
      const tw = .65 + .35 * Math.sin(t * 1.6 + p.off * 3);
      c.fillStyle = 'rgba(' + p.col + ',' + (p.a * env * tw).toFixed(3) + ')'; c.beginPath(); c.arc(x * s, y * s, p.r * s * 1.1, 0, 6.2832); c.fill();
    }
  }

  // ---------- sizing, running, pausing ----------
  let imgsReady = false, raf = 0, visible = false, t0 = performance.now(), stillDrawn = false;
  function layout() {
    const r = root.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5), w = Math.round(r.width * dpr), h = Math.round(w * H / W);
    if (gl.width !== w) { gl.width = w; gl.height = h; }
    if (fx.width !== w) { fx.width = w; fx.height = h; }
    if (G) G.viewport(0, 0, w, h);
    if (raf) { cancelAnimationFrame(raf); raf = 0; frame(performance.now(), false); } else frame(performance.now(), true);   // redraw at once so resizing never blanks
  }
  function frame(now, once) {
    raf = 0;
    const t = (now - t0) / 1000;
    if (calm()) { gl.hidden = true; fx.getContext('2d').clearRect(0, 0, fx.width, fx.height); setCue(.5, 'in', true); return; }
    gl.hidden = !G;
    const b = breath(t);
    if (G) { setTheme(G); G.uniform1f(uT, t); G.uniform1f(uB, b); G.drawArrays(G.TRIANGLE_STRIP, 0, 4); }
    drawFX(t); setCue(b, phase(t), false);
    if (!once && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function setCue(b, ph, still) {
    if (!cue) return;
    if (cue.dataset.ph !== (still ? 'still' : ph)) cue.dataset.ph = still ? 'still' : ph;
    if (dot) dot.style.setProperty('--bs', (.8 + .9 * b).toFixed(3));
  }
  function run() { if (imgsReady && visible && !document.hidden && !raf) { t0 = t0; raf = requestAnimationFrame(frame); } }
  let io = null;
  function watch() {
    if (!('IntersectionObserver' in window)) { visible = true; run(); return; }
    if (io) io.disconnect();
    io = new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; if (visible) run(); }, { threshold: 0 });
    io.observe(root);
  }
  document.addEventListener('visibilitychange', run);
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(root); else addEventListener('resize', layout);
  new MutationObserver(() => { if (!raf) frame(performance.now(), true); run(); }).observe(document.body, { attributes: true, attributeFilter: ['data-motion', 'data-theme'] });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener && matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { frame(performance.now(), true); run(); });

  // load the three pictures, then start
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  Promise.all([ART.light.img, ART.light.m1, ART.light.m2, ART.dark.img, ART.dark.m1, ART.dark.m2].map(load)).then(imgs => {
    try { initGL(imgs); } catch (e) { G = null; }
    imgsReady = true; layout(); watch(); run();
  }).catch(() => { gl.hidden = true; });

  window.MMScene = { layout, watch };
})();
