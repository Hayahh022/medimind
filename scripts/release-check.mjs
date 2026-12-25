// SEC-9: the gate that runs before every release (Netlify runs it as the build command; run it yourself with: node scripts/release-check.mjs).
// 1) static code checks  2) database rule tests on a throw-away Postgres (if installed)  3) cross-user tests against your real Supabase project (if test accounts are configured)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', cwd: new URL('..', import.meta.url).pathname });
let failed = false;
console.log('\n== 1/3 Static security checks'); if (run('node', ['scripts/check-security.mjs']).status !== 0) failed = true;
console.log('\n== 2/3 Database rule tests (local Postgres)');
const haveLocalPg = existsSync('/usr/lib/postgresql') || spawnSync('which', ['postgres']).status === 0;
if (haveLocalPg) { if (run('bash', ['scripts/run-rls-tests.sh']).status !== 0) failed = true; }
else console.log('Skipped: no local Postgres here. Run tests/rls.sql in the Supabase SQL Editor instead (every line must say PASS).');
console.log('\n== 3/3 Cross-user tests against your Supabase project');
const need = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'TEST_EMAIL_A', 'TEST_PASSWORD_A', 'TEST_EMAIL_B', 'TEST_PASSWORD_B'];
if (need.every(k => process.env[k])) { if (run('node', ['tests/cross-user.mjs']).status !== 0) failed = true; }
else if (process.env.REQUIRE_CROSS_USER_TESTS === '1') { console.log('FAILED: REQUIRE_CROSS_USER_TESTS=1 but the test-account settings are missing: ' + need.filter(k => !process.env[k]).join(', ')); failed = true; }
else console.log('WARNING: skipped, because the test-account settings are not set. Before a real release set them (see docs/SECURITY.md) and add REQUIRE_CROSS_USER_TESTS=1 so this step can no longer be skipped.');
console.log(failed ? '\nRELEASE BLOCKED: fix the problems above.' : '\nRelease checks passed.'); process.exit(failed ? 1 : 0);
