// OPTIONAL Web Push sender. NOT deployed or tested here: see README "Reminders that work when the browser is closed".
// Run it every minute (Supabase Dashboard > Edge Functions > Schedules, or pg_cron). Secrets needed:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com), CRON_SECRET  (SUPABASE_URL / SERVICE_ROLE are provided)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
// Constant-time comparison, so the secret cannot be guessed from response timing.
const same = (a: string, b: string) => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0); return d === 0; };
// Only the scheduler calls this: POST, secret in a header (never in the URL), no CORS headers so browsers cannot call it. Nothing about users is logged.
  // How often: no repeat_unit = every day. Dates are 'YYYY-MM-DD'.
  const num = (s: string) => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5, wd = (n: number) => (n + 4) % 7;
  function due(m: any, day: string) {
    const u = m.repeat_unit, s = m.repeat_start; if (!u || !s) return true; if (day < s) return false;
    const a = num(s), b = num(day), every = m.repeat_every || 1;
    if (u === 'day') return (b - a) % every === 0;
    if (u === 'week') { const days = m.repeat_days && m.repeat_days.length ? m.repeat_days : [wd(a)], mon = (n: number) => n - (wd(n) + 6) % 7;
      return days.includes(wd(b)) && ((mon(b) - mon(a)) / 7) % every === 0; }
    const months = (+day.slice(0, 4) - +s.slice(0, 4)) * 12 + (+day.slice(5, 7) - +s.slice(5, 7)), last = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
    return months % every === 0 && +day.slice(8) === Math.min(+s.slice(8), last);   // 29th-31st use the month's last day
  }

Deno.serve(async req => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (req.method !== 'POST' || !secret || !same(req.headers.get('x-cron-secret') ?? '', secret)) return new Response('no', { status: 401 });
  const { data: subs } = await db.from('push_subscriptions').select('*'); let sent = 0;
  for (const s of subs ?? []) {
    const p = s.prefs ?? {}; if (!p.on) continue;
    const now = new Date(), day = now.toLocaleDateString('en-CA', { timeZone: s.tz }), hm = now.toLocaleTimeString('en-GB', { timeZone: s.tz, hour: '2-digit', minute: '2-digit' }), nowM = mins(hm);
    const quiet = p.quiet && (mins(p.qs) < mins(p.qe) ? nowM >= mins(p.qs) && nowM < mins(p.qe) : nowM >= mins(p.qs) || nowM < mins(p.qe));
    const { data: meds } = await db.from('medicines').select('id,name,dose,time,start_date,course_days,repeat_unit,repeat_every,repeat_days,repeat_start').eq('user_id', s.user_id);   // needs migration_v7.sql
    const { data: logs } = await db.from('dose_logs').select('medicine_id').eq('user_id', s.user_id).eq('day', day);
    const taken = new Set((logs ?? []).map((l: any) => l.medicine_id)), rec = s.sent ?? {};
    for (const m of meds ?? []) {
      if (m.course_days && m.start_date) { const last = new Date(m.start_date + 'T00:00:00Z'); last.setUTCDate(last.getUTCDate() + m.course_days - 1); if (day > last.toISOString().slice(0, 10)) continue; }   // course finished: no reminders
      if (!due(m, day)) continue;
      const late = nowM - mins(m.time); if (taken.has(m.id) || late < 0 || late > 240) continue;
      const r = rec[m.id]?.day === day ? rec[m.id] : null, last = r ? new Date(r.last).getTime() : 0;
      const fire = !r || (!quiet && p.repeat > 0 && Date.now() - last >= p.repeat * 60000 && r.n < 8); if (!fire) continue;
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ id: m.id, name: m.name, dose: m.dose, time: m.time.slice(0, 5) })); sent++;
        rec[m.id] = { day, last: new Date().toISOString(), n: r ? r.n + 1 : 0 };
      } catch (e: any) { if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); }
    }
    await db.from('push_subscriptions').update({ sent: rec }).eq('endpoint', s.endpoint);
  }
  return new Response(JSON.stringify({ sent }));
});
