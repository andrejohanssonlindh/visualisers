/* Queue building blocks shared by the queue scenes.
   VIS.Arrivals: arrivals quantised to 16ths. The pattern is seeded per 16th inside the bar and
   re-seeded every 4 bars, so it repeats like a sequencer phrase and then mutates.
   About VIS.PRIO (5.5 %) of items are priority items. With "notes drive arrivals" on,
   each incoming MIDI note becomes an arrival on the next 16th instead.
   VIS.QueueSim: c servers, one queue, priority first then FIFO, balking when full. */
(function () {
  const VIS = window.VIS;

  VIS.Arrivals = function (o) {
    o = Object.assign({ salt: 1, density: 0.3, extra: 0.06 }, o);
    const seed = (Math.random() * 1e9) | 0;
    let id = 0, pending = 0;
    const g = {
      count: 0, prioCount: 0,
      note() { pending = Math.min(pending + 1, 6); },
      make(s) {
        id++;
        const prio = VIS.hash(id, seed, 99) < VIS.PRIO;
        g.count++; if (prio) g.prioCount++;
        return { id, prio, arr: s, u: VIS.hash(id, seed, 5), state: 'wait', x: null, y: null, tx: 0, ty: 0 };
      },
      gen(s) {
        let n = 0;
        if (VIS.state.noteArrivals) { n = pending; pending = 0; }
        else {
          const ph = Math.floor(s / 64), p = VIS.mod(s, 16);
          const dens = o.density * (0.7 + 0.6 * VIS.hash(ph, o.salt, 11));
          if (VIS.hash(p, ph * 31 + o.salt, 3) < dens) n++;
          if (VIS.hash(p, ph * 31 + o.salt, 4) < o.extra) n++;
        }
        const out = [];
        for (let i = 0; i < n; i++) out.push(g.make(s));
        return out;
      },
      prioPct() { return (100 * g.prioCount) / Math.max(1, g.count); },
    };
    return g;
  };

  VIS.QueueSim = function (o) {
    o = Object.assign({ servers: 3, svcMin: 3, svcMax: 12, cap: 40, keep: 64 }, o);
    const A = VIS.Arrivals(o);
    const sim = { o, A, queue: [], servers: new Array(o.servers).fill(null), done: [], log: [], served: 0, balked: 0, ev: [] };
    sim.tick = function (s) {
      const ev = (sim.ev = []);
      sim.servers.forEach((it, k) => {
        if (it && s >= it.end) {
          it.state = 'done'; it.out = s; sim.servers[k] = null;
          sim.done.push(it); sim.served++; ev.push(['resolve', it]); sim.log.push({ s, t: 'r', prio: it.prio });
        }
      });
      for (const it of A.gen(s)) {
        it.svc = o.svcMin + Math.floor(it.u * (o.svcMax - o.svcMin + 1));
        sim.log.push({ s, t: 'a', prio: it.prio });
        if (sim.queue.length >= o.cap && !it.prio) {
          it.state = 'balk'; it.out = s; sim.done.push(it); sim.balked++; ev.push(['balk', it]);
        } else { sim.queue.push(it); ev.push(['arrive', it]); }
      }
      const before = sim.queue.map((i) => i.id).join();
      sim.queue.sort((a, b) => b.prio - a.prio || a.arr - b.arr || a.id - b.id);
      if (sim.queue.map((i) => i.id).join() !== before) ev.push(['reorder']);
      sim.servers.forEach((cur, k) => {
        if (!cur && sim.queue.length) {
          const it = sim.queue.shift();
          it.state = 'serve'; it.start = s; it.end = s + it.svc; it.k = k;
          sim.servers[k] = it; ev.push(['start', it]);
        }
      });
      while (sim.done.length && s - sim.done[0].out > o.keep) sim.done.shift();
      while (sim.log.length && s - sim.log[0].s > o.keep) sim.log.shift();
    };
    sim.note = () => A.note();
    sim.all = () => [...sim.done, ...sim.servers.filter(Boolean), ...sim.queue];
    return sim;
  };
})();
