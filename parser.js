// Turns raw OCR text into candidate medicines. Rule-based on purpose: easy to explain and to measure.
(function (r) {
  const STR = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|ml|iu|units?)\b/i;            // a strength like 500mg
  const PAT = /\b([01])\s*[-–]\s*([01])\s*[-–]\s*([01])(?:\s*[-–]\s*([01]))?\b/; // 1-0-1 style
  const F = [[4, /\b(qid|q\.i\.d|four times|4\s*times)\b/i],
             [3, /\b(tid|tds|t\.i\.d|thrice|three times|3\s*times)\b/i],
             [2, /\b(bid|bd|b\.i\.d|twice|two times|2\s*times)\b/i],
             [1, /\b(od|qd|once|daily|every day|at night|bedtime|hs|nocte)\b/i]];
  const NIGHT = /\b(night|bedtime|hs|nocte)\b/i;
  function freq(s) {
    const p = s.match(PAT); if (p) return p.slice(1).filter(x => x === '1').length || null;
    for (const [n, re] of F) if (re.test(s)) return n;
    return null;
  }
  function parse(text) {
    const L = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean), out = [];
    L.forEach((ln, i) => {
      const m = ln.match(STR); if (!m) return;                              // medicine lines contain a strength
      const name = ln.slice(0, m.index).replace(/^[\s\d.)\-•*]*/, '')
        .replace(/\b(tab|tablet|tabs|cap|capsule|syp|syrup|inj|rx)\b\.?/ig, '')
        .replace(/[^A-Za-z\- ]/g, ' ').replace(/\b([a-z]|oral)\b/ig, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      if (name.length < 3 || /^(sig|disp|dispense|qty|dose|take|refills?|strength)\b/.test(name)) return;
      const next = L[i + 1] && !STR.test(L[i + 1]) ? L[i + 1] : '';        // frequency may sit on the next line
      const rest = ln.slice(m.index + m[0].length) + ' ' + next, n = freq(rest);
      out.push({ name: name.replace(/\b\w/g, c => c.toUpperCase()), dose: m[1] + m[2].toLowerCase(),
                 perDay: n || 1, night: NIGHT.test(rest), certain: !!n });  // certain=false -> user must check
    });
    return out;
  }
  function times(n, night) {
    return n === 1 ? [night ? '21:00' : '08:00'] : n === 2 ? ['08:00', '20:00']
         : n === 3 ? ['08:00', '14:00', '20:00'] : ['08:00', '12:00', '16:00', '20:00'];
  }
  r.MMParse = { parse, times }; if (typeof module !== 'undefined') module.exports = r.MMParse;
})(typeof window !== 'undefined' ? window : globalThis);
