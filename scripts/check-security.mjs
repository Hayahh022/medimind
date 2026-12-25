// SEC-5/6/7 static checks. Run: node scripts/check-security.mjs   Exit code 1 = do not release.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
const root = new URL('..', import.meta.url).pathname, problems = [];
const SKIP = new Set(['node_modules', '.git', 'research', 'eval', 'tests', 'scripts', 'docs', 'assets']);
const walk = d => readdirSync(d).flatMap(n => SKIP.has(n) ? [] : statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
const files = walk(root).filter(f => ['.js', '.html', '.ts', '.json', '.webmanifest', '.toml'].includes(extname(f)) || f.endsWith('_headers'));
const rel = f => f.slice(root.length), bad = (f, m) => problems.push(rel(f) + ': ' + m);
const jwtRole = t => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).role; } catch { return null; } };
for (const f of files) {
  const s = readFileSync(f, 'utf8'), client = !f.includes('supabase/') && !f.endsWith('_headers') && !f.endsWith('.toml');
  // SEC-6: no secrets anywhere
  for (const m of s.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) if (jwtRole(m[0]) !== 'anon') bad(f, 'a token that is not the public anon key (role: ' + jwtRole(m[0]) + ')');
  if (/sb_secret_[A-Za-z0-9_-]{10,}|service_role['"]?\s*[:=]\s*['"][A-Za-z0-9._-]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(s)) bad(f, 'looks like a secret key');
  if (client && /SERVICE_ROLE|service_role|VAPID_PRIVATE|CRON_SECRET/.test(s)) bad(f, 'server-only secret name used in client code');
  if (/[?&](access_token|token|apikey|api_key|key|secret|password|admin)=/i.test(s) && client) bad(f, 'token or secret in a URL');
  if (!client) continue;
  // SEC-5: output escaping, no code from strings, no plain http
  for (const m of s.matchAll(/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write\(|\beval\(|new Function\(/g)) {
    const line = s.slice(0, m.index).split('\n').length, text = s.split('\n')[line - 1];
    if (!(f.endsWith('icons.js') && /innerHTML = P\[name\]/.test(text))) bad(f, 'line ' + line + ': ' + m[0] + ' (use textContent / DOM calls)');
  }
  if (/\son[a-z]+\s*=\s*["']/i.test(s) && f.endsWith('.html')) bad(f, 'inline event handler (blocked by the Content Security Policy)');
  if (/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(s) && f.endsWith('.html')) bad(f, 'inline <script> (blocked by the Content Security Policy)');
  for (const m of s.matchAll(/["'(]http:\/\/(?!localhost|127\.0\.0\.1|www\.w3\.org)[^"')\s]+/g)) bad(f, 'plain http link ' + m[0].slice(1, 60));
  // SEC-7: nothing logged except codes; no trackers; client never names the owner of a row
  for (const m of s.matchAll(/console\.(log|info|debug|error|dir|table)\(/g)) bad(f, 'line ' + s.slice(0, m.index).split('\n').length + ': ' + m[0] + ' (health data could end up in logs)');
  if (/\buser_id\s*:/.test(s)) bad(f, 'sends user_id from the client (the user comes from the signed-in session)');
  if (/google-analytics|googletagmanager|gtag\(|fbq\(|facebook\.net|hotjar|mixpanel|segment\.(com|io)|sentry|clarity\.ms|plausible|matomo|amplitude|datadog|logrocket|fullstory|posthog|newrelic/i.test(s) && !f.endsWith('check-security.mjs')) bad(f, 'third-party tracker / analytics');
  if (/(localStorage|sessionStorage)\.setItem\([^)]*(medicine|allerg|symptom|condition)/i.test(s)) bad(f, 'health data written to browser storage by name');
}
// SEC-5: headers
const H = existsSync(join(root, '_headers')) ? readFileSync(join(root, '_headers'), 'utf8') : '';
for (const h of ['Strict-Transport-Security', 'Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) if (!H.includes(h + ':')) problems.push('_headers: missing ' + h);
const csp = (H.match(/Content-Security-Policy:\s*(.*)/) || [, ''])[1];
if (/script-src[^;]*'unsafe-(inline|eval)'/.test(csp)) problems.push('_headers: script-src allows unsafe-inline/unsafe-eval');
if (!/default-src 'none'/.test(csp) || !/frame-ancestors 'none'/.test(csp) || !/object-src 'none'/.test(csp) || !/upgrade-insecure-requests/.test(csp)) problems.push('_headers: CSP is missing default-src/frame-ancestors/object-src/upgrade-insecure-requests');
if (/Access-Control-Allow-Origin:\s*\*/i.test(H)) problems.push('_headers: wildcard CORS');
// SEC-3/4: schema
const sql = readdirSync(join(root, 'supabase')).filter(f => f.endsWith('.sql')).map(f => readFileSync(join(root, 'supabase', f), 'utf8')).join('\n');
if (/\b(serial|bigserial|identity)\b/i.test(sql)) problems.push('supabase: sequential ids (serial/identity) found');
if (/public\s*=\s*true/i.test(sql.replace(/on conflict[\s\S]*?;/gi, ''))) problems.push('supabase: a public storage bucket');
const tables = [...sql.matchAll(/create table(?: if not exists)?\s+(?:public\.)?(\w+)/gi)].map(m => m[1]);
for (const t of tables) if (!new RegExp('enable row level security|alter table\\s+' + t + '\\s+enable row level security|%I', 'i').test(sql) || !new RegExp(t, 'i').test(sql)) problems.push('supabase: table ' + t + ' has no row-level security');
console.log(problems.length ? 'SECURITY CHECK FAILED\n - ' + problems.join('\n - ') : 'Security static checks: ' + files.length + ' files scanned, all clean');
process.exit(problems.length ? 1 : 0);
