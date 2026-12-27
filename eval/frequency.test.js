global.window = global; require('../remind-core.js'); const a = require('assert'), C = window.MMCore;
const n = (u, e, s, d, from, k = 3) => C.next({ repeat_unit: u, repeat_every: e, repeat_start: s, repeat_days: d }, from || s, k).join();
a.equal(n('day', 2, '2026-12-30'), '2026-12-30,2027-01-01,2027-01-03');
a.equal(n('week', 1, '2026-12-28', [1, 4]), '2026-12-28,2026-12-31,2027-01-04');
a.equal(n('week', 2, '2026-12-27'), '2026-12-27,2027-01-10,2027-01-24');
a.equal(n('month', 1, '2027-01-31'), '2027-01-31,2027-02-28,2027-03-31');
a.equal(n('month', 1, '2028-01-30'), '2028-01-30,2028-02-29,2028-03-30');
a.ok(C.due({}, '2026-12-27')); console.log('frequency rules: all passed');
