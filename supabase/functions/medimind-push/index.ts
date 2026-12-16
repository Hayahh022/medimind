// OPTIONAL Web Push sender. NOT deployed or tested here: see README "Reminders that work when the browser is closed".
// Run it every minute (Supabase Dashboard > Edge Functions > Schedules, or pg_cron). Secrets needed:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com), CRON_SECRET  (SUPABASE_URL / SERVICE_ROLE are provided)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
Deno.serve(async req => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('no', { status: 401 });
  const { data: subs } = await db.from('push_subscriptions').select('*'); let sent = 0;
  for (const s of subs ?? []) {
    const p = s.prefs ?? {}; if (!p.on) continue;
    const now = new Date(), day = now.toLocaleDateString('en-CA', { timeZone: s.tz }), hm = now.toLocaleTimeString('en-GB', { timeZone: s.tz, hour: '2-digit', minute: '2-digit' }), nowM = mins(hm);
    const quiet = p.quiet && (mins(p.qs) < mins(p.qe) ? nowM >= mins(p.qs) && nowM < mins(p.qe) : nowM >= mins(p.qs) || nowM < mins(p.qe));
    const { data: meds } = await db.from('medicines').select('id,name,dose,time').eq('user_id', s.user_id);
    const { data: logs } = await db.from('dose_logs').select('medicine_id').eq('user_id', s.user_id).eq('day', day);
    const taken = new Set((logs ?? []).map((l: any) => l.medicine_id)), rec = s.sent ?? {};
    for (const m of meds ?? []) {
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

