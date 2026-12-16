// Usage: node eval/run.js   (compares parser output with hand-written ground truth)
const { parse } = require('../parser.js'), S = require('./samples.json');
let exp = 0, found = 0, full = 0, fp = 0;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
for (const s of S) {
  const p = parse(s.text);
  s.expected.forEach(e => { exp++; const m = p.find(x => same(x.name, e.name));
    if (m) { found++; if (m.dose === e.dose && m.perDay === e.perDay) full++; } });
  p.forEach(x => { if (!s.expected.some(e => same(e.name, x.name))) fp++; });
}
const pc = v => (v / exp * 100).toFixed(0) + '%';
console.log(`Medicines expected: ${exp}\nName found: ${found} (${pc(found)})\nName+dose+frequency correct: ${full} (${pc(full)})\nFalse extras: ${fp}`);
