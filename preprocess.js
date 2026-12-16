// Photo clean-up with OpenCV.js before OCR: grayscale -> denoise -> adaptive threshold -> straighten (deskew).
// OpenCV (about 9 MB) is only downloaded the first time someone scans, so the rest of the site stays fast.
window.MMPrep = (() => {
  let loading = null;
  const load = () => loading || (loading = new Promise((res, rej) => {
    const ready = () => window.cv && window.cv.Mat;
    if (ready()) return res();
    const s = document.createElement('script'); s.src = 'https://docs.opencv.org/4.x/opencv.js'; s.async = true;
    s.onerror = () => rej(new Error('OpenCV could not be loaded'));
    s.onload = () => { if (window.cv && typeof window.cv.then === 'function') window.cv.then(m => { window.cv = m; }); };
    document.head.append(s); const t0 = Date.now(), t = setInterval(() => { if (ready()) { clearInterval(t); res(); } else if (Date.now() - t0 > 40000) { clearInterval(t); rej(new Error('OpenCV took too long to load')); } }, 100);
  }));

  // Try tilts from -10 to +10 degrees; the right one makes the rows of text line up (highest variance of the row sums).
  function skewAngle(bw) {
    const small = new cv.Mat(), inv = new cv.Mat(), s = Math.min(1, 500 / bw.cols); let best = 0, bestV = -1;
    cv.resize(bw, small, new cv.Size(0, 0), s, s, cv.INTER_AREA); cv.bitwise_not(small, inv);
    for (let a = -10; a <= 10; a += .5) {
      const M = cv.getRotationMatrix2D(new cv.Point(inv.cols / 2, inv.rows / 2), a, 1), r = new cv.Mat(), sums = new cv.Mat();
      cv.warpAffine(inv, r, M, new cv.Size(inv.cols, inv.rows), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(0));
      cv.reduce(r, sums, 1, cv.REDUCE_SUM, cv.CV_32S);
      const d = sums.data32S; let mean = 0, v = 0; for (let i = 0; i < d.length; i++) mean += d[i]; mean /= d.length; for (let i = 0; i < d.length; i++) v += (d[i] - mean) ** 2;
      if (v > bestV) { bestV = v; best = a; } M.delete(); r.delete(); sums.delete();
    }
    small.delete(); inv.delete(); return best;
  }

  async function enhance(file) {
    await load();
    const bmp = await createImageBitmap(file), big = Math.max(bmp.width, bmp.height), k = big < 1200 ? 1.5 : Math.min(1, 1600 / big), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const src = cv.imread(c), g = new cv.Mat(), bw = new cv.Mat(), out = new cv.Mat();
    try {
      cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY); cv.medianBlur(g, g, 3);                                              // 1) gray + remove speckle noise
      cv.adaptiveThreshold(g, bw, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 31, 15);                    // 2) fixes shadows and uneven light
      const ang = skewAngle(bw), M = cv.getRotationMatrix2D(new cv.Point(bw.cols / 2, bw.rows / 2), ang, 1);       // 3) straighten
      cv.warpAffine(bw, out, M, new cv.Size(bw.cols, bw.rows), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255)); M.delete();
      const o = document.createElement('canvas'); cv.imshow(o, out); o.dataset.angle = String(ang); return o;
    } finally { [src, g, bw, out].forEach(m => m.delete()); }
  }
  return { enhance };
})();
