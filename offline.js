// Offline use: today's schedule is kept on this device, and "Taken / Undo" taps made without a connection wait in a queue
// and are sent when the connection returns. Only the medicine list and recent dose records are kept (cleared on sign-out).
(function () {
  const $ = id => document.getElementById(id);
  const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
  const Q = 'mm_q', snapKey = uid => 'mm_snap:' + uid;
  const isNet = e => !!e && /fetch|network|load failed|timeout|offline|connection/i.test(e.message || String(e));
  const queue = () => ls.get(Q, []), setQ = q => { ls.set(Q, q); document.dispatchEvent(new Event('mm:q')); bar(); };

  // Taken / Undo while offline. Doing the opposite of a waiting action simply cancels it.
  function queueTake(id, on, day) {
    const q = queue(), i = q.findIndex(x => x.t === 'take' && x.id === id && x.day === day && x.on !== on);
    if (i >= 0) q.splice(i, 1); else q.push({ t: 'take', id, day, on, at: new Date().toISOString() }); setQ(q);
  }
  const queueStock = (ids, delta) => { const q = queue(); q.push({ t: 'stock', ids, delta }); setQ(q); };

  // A saved copy of the last good load, with waiting actions applied on top so the screen matches what the person did.
  const save = (uid, all, hist) => ls.set(snapKey(uid), { all, hist, at: Date.now() });
  const restore = uid => ls.get(snapKey(uid), null);
  function overlay(all, hist) {
    const q = queue(); if (!q.length) return { all, hist };
    hist = hist.slice(); all = all.map(r => ({ ...r }));
    q.forEach(x => {
      if (x.t === 'take') { hist = hist.filter(r => !(r.medicine_id === x.id && r.day === x.day)); if (x.on) hist.push({ medicine_id: x.id, day: x.day, taken_at: x.at }); }
      else all.forEach(r => { if (x.ids.includes(r.id) && r.stock != null) r.stock = Math.max(0, r.stock + x.delta); });
    });
    return { all, hist };
  }

  let flushing = null;
  function flush() {
    if (flushing) return flushing; if (!queue().length || !navigator.onLine) return Promise.resolve(true);
    return flushing = (async () => {
      try {
        for (const x of queue()) {
          let err = null;
          if (x.t === 'take') {
            if (x.on) { const { data, error } = await db.from('dose_logs').select('id').eq('medicine_id', x.id).eq('day', x.day); err = error;
              if (!err && !(data || []).length) ({ error: err } = await db.from('dose_logs').insert({ medicine_id: x.id, day: x.day, taken_at: x.at })); }
            else ({ error: err } = await db.from('dose_logs').delete().eq('medicine_id', x.id).eq('day', x.day));
          } else {
            const { data, error } = await db.from('medicines').select('stock').eq('id', x.ids[0]).limit(1); err = error;
            if (!err && data && data[0] && data[0].stock != null) ({ error: err } = await db.from('medicines').update({ stock: Math.max(0, data[0].stock + x.delta) }).in('id', x.ids));
          }
          if (err && isNet(err)) return false;                               // still offline: keep this and the rest
          setQ(queue().slice(1));                                              // done (a non-network error is dropped so it cannot block the queue)
        }
        return true;
      } catch (e) { return false; } finally { flushing = null; }
    })();
  }

  // ----- the "you are offline" bar -----
  let off = false;
  function bar() {
    const b = $('offBar'); if (!b) return; const n = queue().length, on = !navigator.onLine || off || n > 0; b.hidden = !on; if (!on) return;
    $('offTxt').textContent = !navigator.onLine || off ? `You are offline. Showing your saved schedule.${n ? ` ${n} change${n > 1 ? 's' : ''} will sync when you are back online.` : ''}` : `Syncing ${n} change${n > 1 ? 's' : ''}…`;
  }
  document.addEventListener('mm:data', e => { off = !!(e.detail && e.detail.offline); bar(); });
  const back = async () => { bar(); if (navigator.onLine && typeof db !== 'undefined') { await flush(); if (typeof load === 'function' && $('app') && !$('app').hidden) load(); } };
  addEventListener('online', back); addEventListener('offline', bar); document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
  bar();

  // Privacy: nothing health-related stays on the device after sign-out.
  if (typeof db !== 'undefined') db.auth.onAuthStateChange(ev => { if (ev !== 'SIGNED_OUT') return; try { Object.keys(localStorage).filter(k => k === Q || k.startsWith('mm_snap:')).forEach(k => localStorage.removeItem(k)); } catch (e) {} bar(); });
  window.MMOffline = { isNet, queueTake, queueStock, save, restore, overlay, flush, pending: () => queue().length };
})();
