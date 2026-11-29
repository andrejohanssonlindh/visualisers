/* Pack "queues": arrival, waiting, reordering and resolve patterns.
   Everything advances on 16th steps from the clock; drawing eases toward the sim state between steps.
   Priority items (VIS.PRIO, about 5.5 %) are drawn filled and jump the queue. */
(function () {
  const V = window.VIS, st = V.state, ink = V.ink;

  function item(ctx, it, x, y, s, e, alpha = 1) {
    if (it.prio) {
      ctx.fillStyle = ink(alpha);
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
      const r = s * (0.8 + 0.6 * e);
      ctx.strokeStyle = ink(0.6 * alpha * e);
      ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    } else {
      ctx.strokeStyle = ink(0.8 * alpha);
      ctx.strokeRect(x - s / 2, y - s / 2, s, s);
    }
  }

  /* 1. Single line: three servers, one queue, priority items swoop to the front.
        Arrivals tick along the bottom raster, resolves along the top. */
  (() => {
    let sim;
    V.register({
      pack: 'queues', name: 'Single line', warm: 96,
      init() { sim = V.QueueSim({ servers: 3, density: 0.27, extra: 0.05, svcMin: 4, svcMax: 14, cap: 36, keep: 96, salt: 3 }); },
      step(s) { sim.tick(s); },
      note() { sim.note(); },
      draw(ctx, F) {
        const { W, H, U, dt, e } = F, now = F.step + F.sub;
        V.fade(ctx, 1);
        const cap = sim.o.cap, x0 = W * 0.06, x1 = W * 0.74, slot = (x1 - x0) / cap;
        const sz = Math.max(3, Math.min(slot * 0.62, H * 0.05)), cy = H * 0.5, sx = W * 0.86, gap = Math.max(sz * 2.8, H * 0.1), box = sz * 2;
        ctx.lineWidth = Math.max(1, U * 1.4);

        sim.servers.forEach((it, k) => {
          const y = cy + (k - 1) * gap;
          ctx.strokeStyle = ink(0.55); ctx.strokeRect(sx - box / 2, y - box / 2, box, box);
          if (it) {
            const p = V.clamp((now - it.start) / it.svc);
            ctx.fillStyle = ink(0.9);
            ctx.fillRect(sx + box * 0.75, y + box / 2 - box * p, Math.max(2, U * 4), box * p);
            it.tx = sx; it.ty = y;
          }
        });
        sim.queue.forEach((it, j) => { it.tx = x1 - j * slot; it.ty = cy; });
        for (const it of sim.done) {
          if (it.state === 'balk') { it.tx = it.x ?? x0; it.ty = H + 60; }
          else { it.tx = W + 60; }
        }
        for (const it of sim.all()) {
          if (it.x === null) { it.x = -sz * 2; it.y = cy; }
          const ty = it.ty;
          if (it.prio && it.state === 'wait') it.ty -= Math.min(H * 0.16, Math.abs(it.tx - it.x) * 0.6);
          V.approach(it, dt, it.state === 'done' ? 5 : 9);
          it.ty = ty;
          const age = now - it.arr;
          const a = it.out !== undefined ? V.clamp(1 - (now - it.out) / 12) : 1;
          const s = sz * (it.prio ? 1.35 : 1) * (age < 1 ? 1.6 - 0.6 * age : 1);
          item(ctx, it, it.x, it.y, s, e, a);
        }

        const px = (W * 0.88) / sim.o.keep, bw = Math.max(1, U * 2.5);
        for (const l of sim.log) {
          const x = W * 0.94 - (now - l.s) * px;
          const h = l.prio ? H * 0.07 : H * 0.025;
          ctx.fillStyle = ink(l.prio ? 1 : 0.5);
          if (l.t === 'a') ctx.fillRect(x, H * 0.9 - h, bw, h); else ctx.fillRect(x, H * 0.1, bw, h);
        }
        ctx.font = V.font(24); ctx.fillStyle = ink(0.65);
        ctx.fillText('RESOLVE', x0, H * 0.085);
        ctx.fillText('ARRIVE', x0, H * 0.93);
        ctx.fillText(`n ${sim.A.count} · priority ${sim.A.prioPct().toFixed(1)}% · served ${sim.served} · balked ${sim.balked} · waiting ${sim.queue.length}`, x0, H * 0.3);
      },
    });
  })();

  /* 2. Raster: every item is a line from arrival to resolve on a scrolling time axis.
        Thin = waiting, thick = being served. Rows are packed first-free, so load shows as height. */
  (() => {
    let sim, rows, rowFree;
    V.register({
      pack: 'queues', name: 'Arrival raster', warm: 320,
      init(F) {
        sim = V.QueueSim({ servers: 4, density: 0.26, extra: 0.06, svcMin: 3, svcMax: 14, cap: 60, keep: 320, salt: 7 });
        rows = Math.max(16, Math.min(60, Math.floor(F.H / (F.U * 14))));
        rowFree = new Array(rows).fill(-1e9);
      },
      step(s) {
        sim.tick(s);
        for (const [t, it] of sim.ev) {
          if (t === 'arrive' || t === 'balk') {
            let r = rowFree.findIndex((v) => v <= s);
            if (r < 0) r = it.id % rows;
            it.row = r; rowFree[r] = t === 'balk' ? s + 2 : 1e9;
          } else if (t === 'start') rowFree[it.row] = it.end + 2;
        }
      },
      note() { sim.note(); },
      draw(ctx, F) {
        const { W, H, U, e } = F, now = F.step + F.sub;
        V.fade(ctx, 1);
        const top = H * 0.1, rowH = (H * 0.8) / rows, playX = W * 0.88, pps = (playX - W * 0.04) / (sim.o.keep * 0.85);
        const X = (t) => playX - (now - t) * pps;

        ctx.strokeStyle = ink(0.12); ctx.lineWidth = 1; ctx.beginPath();
        for (let t = Math.floor(now / 4) * 4; X(t) > 0; t -= 4) {
          const x = X(t), big = t % 16 === 0;
          ctx.moveTo(x, H * 0.93); ctx.lineTo(x, H * (big ? 0.96 : 0.945));
        }
        ctx.stroke();

        const thin = new Path2D();
        for (const it of sim.all()) {
          if (it.row === undefined) continue;
          const y = top + it.row * rowH + rowH / 2;
          const xa = X(it.arr);
          if (xa < -10) continue;
          const waitEnd = it.start ?? it.out ?? now;
          thin.moveTo(xa, y); thin.lineTo(X(Math.min(waitEnd, now)), y);
          ctx.fillStyle = ink(it.prio ? 1 : 0.7);
          ctx.fillRect(xa - 1, y - rowH * 0.35, Math.max(1, U * 2), rowH * 0.7);
          if (it.start !== undefined && it.start <= now) {
            const xs = X(it.start), xe = X(Math.min(it.end, now)), h = rowH * (it.prio ? 0.9 : 0.5);
            ctx.fillStyle = ink(it.prio ? 1 : 0.75);
            ctx.fillRect(xs, y - h / 2, Math.max(1, xe - xs), h);
          }
          if (it.out !== undefined && it.state === 'done') {
            ctx.fillStyle = ink(it.prio ? 1 : 0.9);
            ctx.fillRect(X(it.out), y - rowH * 0.5, Math.max(1, U * 2), rowH);
          }
          if (it.prio) {
            ctx.fillStyle = ink(0.07 + 0.15 * e);
            ctx.fillRect(0, y - 0.5, W, 1);
            ctx.fillStyle = ink(1);
            ctx.fillRect(playX + 8 * U, y - rowH * 0.4, 12 * U, rowH * 0.8);
          }
        }
        ctx.strokeStyle = ink(0.35); ctx.lineWidth = 1; ctx.stroke(thin);
        ctx.fillStyle = ink(0.5); ctx.fillRect(playX, top - rowH, 1, H * 0.82);
        ctx.font = V.font(24); ctx.fillStyle = ink(0.65);
        ctx.fillText('ARRIVAL ── WAIT ━━ SERVICE │ RESOLVE', W * 0.04, H * 0.06);
        ctx.fillText(`t ${Math.floor(now)} · ${sim.queue.length} waiting · ${sim.servers.filter(Boolean).length}/4 busy`, playX - 260 * U, H * 0.06);
      },
    });
  })();

  /* 3. Re-sort: odd-even transposition sort, one pass per 16th. The most urgent item resolves
        every beat and a new one drops in at a random spot; every 4 bars the buffer is shaken. */
  (() => {
    let items, arcs, gone, id, seed, N;
    const key = (it) => it.key;
    function make() {
      id++;
      const prio = V.hash(id, seed, 99) < V.PRIO;
      return { id, prio, key: prio ? 1 + V.hash(id, seed, 6) * 0.15 : 0.06 + 0.86 * V.hash(id, seed, 5), x: null };
    }
    V.register({
      pack: 'queues', name: 'Re-sort',
      init() {
        N = st.Q ? 32 : 56; id = 0; seed = (Math.random() * 1e9) | 0; arcs = []; gone = [];
        items = Array.from({ length: N }, make);
      },
      step(s) {
        const par = V.mod(s, 2);
        for (let i = par; i + 1 < N; i += 2) {
          if (key(items[i]) < key(items[i + 1])) {
            [items[i], items[i + 1]] = [items[i + 1], items[i]];
            arcs.push({ i, t: s, prio: items[i].prio });
          }
        }
        if (V.mod(s, 4) === 0) {
          const out = items.shift(); out.out = s; gone.push(out);
          items.splice(Math.floor(V.hash(s, seed, 7) * N), 0, make());
        }
        if (V.mod(s, 64) === 32) {
          for (let k = 0; k < N * 0.3; k++) {
            const a = Math.floor(V.hash(s, k, seed) * N), b = Math.floor(V.hash(k, s, seed) * N);
            [items[a], items[b]] = [items[b], items[a]];
          }
        }
        arcs = arcs.filter((a) => s - a.t < 3);
        gone = gone.filter((g) => s - g.out < 8);
      },
      draw(ctx, F) {
        const { W, H, U, dt, e } = F, now = F.step + F.sub;
        V.fade(ctx, 1);
        const x0 = W * 0.08, colW = (W * 0.84) / N, base = H * 0.78, maxH = H * 0.6, bw = Math.max(1, colW * 0.62);
        items.forEach((it, i) => {
          it.tx = x0 + i * colW; it.ty = 0;
          if (it.x === null) { it.x = it.tx; it.y = -H; }
          V.approach(it, dt, 11);
          const h = (maxH * Math.min(it.key, 1.15)) / 1.15, y = base - h;
          const drop = Math.max(0, -it.y); // new items fall in from above
          ctx.fillStyle = ink(it.prio ? 1 : 0.55);
          ctx.fillRect(it.x, y - drop, bw, h);
          if (it.prio) {
            const r = bw * (1 + e);
            ctx.fillRect(it.x + bw / 2 - r / 2, y - bw * 2.2 - r / 2, r, r);
          }
        });
        for (const g of gone) {
          const a = V.clamp(1 - (now - g.out) / 8), h = (maxH * Math.min(g.key, 1.15)) / 1.15, lift = (now - g.out) * H * 0.04;
          ctx.strokeStyle = ink(0.7 * a); ctx.lineWidth = 1;
          ctx.strokeRect(x0 - colW * 1.5, base - h - lift, bw, h);
        }
        ctx.lineWidth = Math.max(1, U * 1.2);
        for (const a of arcs) {
          const al = V.clamp(1 - (now - a.t) / 3);
          ctx.strokeStyle = ink((a.prio ? 0.9 : 0.4) * al);
          ctx.beginPath();
          ctx.arc(x0 + (a.i + 0.5) * colW + bw / 2, base + 10 * U, colW / 2, 0, Math.PI);
          ctx.stroke();
        }
        let inOrder = 0;
        for (let i = 0; i + 1 < N; i++) if (items[i].key >= items[i + 1].key) inOrder++;
        ctx.font = V.font(24); ctx.fillStyle = ink(0.65);
        ctx.fillText(`ODD-EVEN TRANSPOSITION · pass ${F.step % 2 ? 'odd' : 'even'} · ${Math.round((100 * inOrder) / (N - 1))}% in order · ${arcs.length} swaps`, x0, H * 0.12);
        ctx.fillText('most urgent resolves every beat →', x0, base + 50 * U);
      },
    });
  })();

  /* 4. Lanes: six servers with their own queues. Arrivals join the shortest lane, priority goes to
        the front of its lane, and the tail jockeys across when lanes differ by 2 or more. */
  (() => {
    let lanes, A, done, hops, svcF;
    const C = 6, MAXQ = 12;
    const len = (l) => l.q.length + (l.srv ? 1 : 0);
    V.register({
      pack: 'queues', name: 'Lanes', warm: 96,
      init() {
        A = V.Arrivals({ salt: 5, density: 0.62, extra: 0.1 });
        lanes = Array.from({ length: C }, () => ({ q: [], srv: null }));
        svcF = Array.from({ length: C }, (_, k) => 0.8 + 0.8 * V.hash(k, 5, 1));
        done = []; hops = [];
      },
      step(s) {
        lanes.forEach((l) => { if (l.srv && s >= l.srv.end) { l.srv.state = 'done'; l.srv.out = s; done.push(l.srv); l.srv = null; } });
        for (const it of A.gen(s)) {
          it.svc = 4 + Math.round(it.u * 14);
          const off = Math.floor(V.hash(it.id, 3, 3) * C);
          let k = off;
          for (let j = 0; j < C; j++) { const c = (off + j) % C; if (len(lanes[c]) < len(lanes[k])) k = c; }
          if (lanes[k].q.length >= MAXQ && !it.prio) { it.state = 'balk'; it.out = s; done.push(it); continue; }
          it.lane = k;
          if (it.prio) { const p = lanes[k].q.findIndex((o) => !o.prio); lanes[k].q.splice(p < 0 ? lanes[k].q.length : p, 0, it); }
          else lanes[k].q.push(it);
        }
        let hi = 0, lo = 0;
        lanes.forEach((l, k) => { if (len(l) > len(lanes[hi])) hi = k; if (len(l) < len(lanes[lo])) lo = k; });
        if (len(lanes[hi]) - len(lanes[lo]) >= 2) {
          const q = lanes[hi].q, last = q[q.length - 1];
          if (last && !last.prio) { q.pop(); last.lane = lo; lanes[lo].q.push(last); hops.push({ it: last, fx: last.x, fy: last.y, t: s }); }
        }
        lanes.forEach((l, k) => {
          if (!l.srv && l.q.length) { const it = l.q.shift(); it.state = 'serve'; it.start = s; it.end = s + Math.round(it.svc * svcF[k]); l.srv = it; }
        });
        done = done.filter((d) => s - d.out < 16);
        hops = hops.filter((h) => s - h.t < 3);
      },
      note() { A.note(); },
      draw(ctx, F) {
        const { W, H, U, dt, e } = F, now = F.step + F.sub;
        V.fade(ctx, 0.45);
        const lx = (k) => W * (0.14 + (0.72 * k) / (C - 1)), srvY = H * 0.14;
        const slot = Math.min((H * 0.66) / (MAXQ + 1), ((W * 0.72) / (C - 1)) * 0.5), sz = slot * 0.66, box = sz * 1.8;
        const ex = W / 2, ey = H * 1.02;
        ctx.lineWidth = Math.max(1, U * 1.3);
        const fan = new Path2D(), all = [];
        lanes.forEach((l, k) => {
          ctx.strokeStyle = ink(0.55); ctx.strokeRect(lx(k) - box / 2, srvY - box / 2, box, box);
          if (l.srv) {
            const p = V.clamp((now - l.srv.start) / (l.srv.end - l.srv.start));
            ctx.fillStyle = ink(0.25); ctx.fillRect(lx(k) - box / 2, srvY + box / 2 - box * p, box, box * p);
            l.srv.tx = lx(k); l.srv.ty = srvY; all.push(l.srv);
          }
          l.q.forEach((it, j) => { it.tx = lx(k); it.ty = srvY + box / 2 + (j + 0.9) * slot; all.push(it); });
        });
        for (const d of done) { if (d.state === 'balk') { d.tx = d.x ?? ex; d.ty = H + 80; } else { d.ty = -80; } all.push(d); }
        for (const it of all) {
          if (it.x === null) { it.x = ex; it.y = ey; }
          V.approach(it, dt, it.state === 'done' ? 5 : 7);
          if (Math.hypot(it.tx - it.x, it.ty - it.y) > sz && it.state === 'wait' && now - it.arr < 6) { fan.moveTo(ex, ey); fan.lineTo(it.x, it.y); }
          const a = it.out !== undefined ? V.clamp(1 - (now - it.out) / 10) : 1;
          item(ctx, it, it.x, it.y, sz * (it.prio ? 1.3 : 1), e, a);
        }
        ctx.strokeStyle = ink(0.22); ctx.lineWidth = 1; ctx.stroke(fan);
        for (const h of hops) {
          if (h.fx === null) continue;
          ctx.strokeStyle = ink(0.8 * V.clamp(1 - (now - h.t) / 3));
          ctx.beginPath(); ctx.moveTo(h.fx, h.fy);
          ctx.quadraticCurveTo((h.fx + h.it.x) / 2, Math.min(h.fy, h.it.y) - slot * 2, h.it.x, h.it.y); ctx.stroke();
        }
        ctx.font = V.font(24); ctx.fillStyle = ink(0.65);
        ctx.fillText(`JOIN SHORTEST · JOCKEY AT Δ≥2 · lengths ${lanes.map(len).join(' ')} · priority ${A.prioPct().toFixed(1)}%`, W * 0.04, H * 0.05);
      },
    });
  })();

  /* 5. Waiting room: seats fill in reading order, the counter calls the most urgent then the oldest.
        Every bar the room compacts, priority to the front rows. Rings show how long each has waited. */
  (() => {
    let sim, seats, cols, rows, calls;
    V.register({
      pack: 'queues', name: 'Waiting room', warm: 128,
      init() {
        cols = st.Q ? 12 : 16; rows = st.Q ? 6 : 8;
        sim = V.QueueSim({ servers: 4, density: 0.24, extra: 0.05, svcMin: 6, svcMax: 22, cap: cols * rows, keep: 24, salt: 9 });
        seats = new Array(cols * rows).fill(null); calls = [];
      },
      step(s) {
        sim.tick(s);
        for (const [t, it] of sim.ev) {
          if (t === 'arrive') { const i = seats.indexOf(null); it.seat = i; if (i >= 0) seats[i] = it; }
          else if (t === 'start') { if (it.seat >= 0) seats[it.seat] = null; calls.push({ it, fx: it.x, fy: it.y, t: s }); }
        }
        if (V.mod(s, 16) === 0) {
          const occ = seats.filter(Boolean).sort((a, b) => b.prio - a.prio || a.seat - b.seat);
          seats.fill(null);
          occ.forEach((it, i) => { seats[i] = it; it.seat = i; });
        }
        calls = calls.filter((c) => s - c.t < 8);
      },
      note() { sim.note(); },
      draw(ctx, F) {
        const { W, H, U, dt, e } = F, now = F.step + F.sub;
        V.fade(ctx, 1);
        const cell = Math.min((W * 0.8) / cols, (H * 0.56) / rows), gx = (W - cell * cols) / 2, gy = H * 0.1, sz = cell * 0.46;
        const cx = (k) => W * (0.2 + 0.2 * k), cy = H * 0.84, box = cell * 0.9;
        const pos = (i) => [gx + (i % cols + 0.5) * cell, gy + (Math.floor(i / cols) + 0.5) * cell];
        ctx.strokeStyle = ink(0.15); ctx.lineWidth = 1; ctx.beginPath();
        for (let i = 0; i < cols * rows; i++) {
          if (seats[i]) continue;
          const [x, y] = pos(i), m = sz * 0.25;
          ctx.moveTo(x - m, y); ctx.lineTo(x + m, y); ctx.moveTo(x, y - m); ctx.lineTo(x, y + m);
        }
        ctx.stroke();
        ctx.lineWidth = Math.max(1, U * 1.3);
        sim.servers.forEach((it, k) => {
          ctx.strokeStyle = ink(0.55); ctx.strokeRect(cx(k) - box / 2, cy - box / 2, box, box);
          if (it) {
            const p = V.clamp((now - it.start) / it.svc);
            ctx.fillStyle = ink(0.9); ctx.fillRect(cx(k) - box / 2, cy + box / 2 + 6 * U, box * p, Math.max(2, U * 4));
            it.tx = cx(k); it.ty = cy;
          }
        });
        let longest = 0;
        for (const it of sim.queue) {
          if (it.seat >= 0) [it.tx, it.ty] = pos(it.seat); else { it.tx = gx - cell; it.ty = gy + cell * rows; }
          longest = Math.max(longest, now - it.arr);
        }
        for (const it of sim.done) { if (it.state === 'balk') { it.tx = -80; it.ty = gy; } else { it.ty = H + 80; } }
        for (const it of sim.all()) {
          if (it.x === null) { it.x = -cell; it.y = gy; }
          V.approach(it, dt, 8);
          const a = it.out !== undefined ? V.clamp(1 - (now - it.out) / 10) : 1;
          item(ctx, it, it.x, it.y, sz * (it.prio ? 1.25 : 1), e, a);
          if (it.state === 'wait') {
            const w = V.clamp((now - it.arr) / 96);
            ctx.strokeStyle = ink(0.45); ctx.beginPath();
            ctx.arc(it.x, it.y, sz * 0.85, -Math.PI / 2, -Math.PI / 2 + w * Math.PI * 2); ctx.stroke();
            if (it.prio) {
              ctx.strokeStyle = ink(1); ctx.beginPath();
              ctx.moveTo(it.x - cell * 0.5, it.y); ctx.lineTo(it.x + cell * 0.5, it.y);
              ctx.moveTo(it.x, it.y - cell * 0.5); ctx.lineTo(it.x, it.y + cell * 0.5); ctx.stroke();
            }
          }
        }
        for (const c of calls) {
          if (c.fx === null) continue; // called during warm-up, before it was ever drawn
          ctx.strokeStyle = ink((c.it.prio ? 1 : 0.6) * V.clamp(1 - (now - c.t) / 8));
          ctx.beginPath(); ctx.moveTo(c.fx, c.fy); ctx.lineTo(cx(c.it.k), cy - box / 2); ctx.stroke();
        }
        ctx.font = V.font(24); ctx.fillStyle = ink(0.65);
        ctx.fillText(`WAITING ROOM · ${sim.queue.length}/${cols * rows} seated · longest wait ${Math.floor(longest)} steps · compacts every bar`, gx, gy - 14 * U);
      },
    });
  })();
})();
