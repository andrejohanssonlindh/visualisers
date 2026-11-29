/* Pack "gen": one steerable Generator. Its knobs live in VIS.gen (core/knobs.js). Each frame the scene adds
   Drift and the audio (bass → zoom/weight, mid → spin, high → chaos, hits → re-roll) to them, stores the
   result in G.live (the small dot on each knob), then draws one Form copied around the centre Symmetry
   times, mirrored on odd copies, clipped to wedges for the forms that tile. Motion runs in beats, so it
   follows the clock (MIDI, audio or internal). */
(function () {
  const V = window.VIS, st = V.state, ink = V.ink, G = V.gen, TAU = Math.PI * 2;
  let T = 0, spin = 0, prevB = null, lastHits = 0, bump = 0;

  const polar = (p, r0, r1, a0, a1) => { // annular cell
    p.moveTo(r0 * Math.cos(a0), r0 * Math.sin(a0));
    p.lineTo(r1 * Math.cos(a0), r1 * Math.sin(a0));
    p.arc(0, 0, r1, a0, a1);
    p.lineTo(r0 * Math.cos(a1), r0 * Math.sin(a1));
    p.arc(0, 0, r0, a1, a0, true);
    p.closePath();
  };

  const FORMS = [
    { name: 'Rays', clip: true, draw(ctx, o) {
      const { A, R, P, seed, T } = o, n = Math.max(1, Math.round((6 + P.density * 110) / o.sym)), lv = Math.round(P.depth * 4);
      const spec = V.audio.on ? V.audio.spectrum(n) : null, r0 = R * 0.06, tips = [], p = new Path2D();
      const branch = (x, y, ang, len, l, key) => {
        const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
        p.moveTo(x, y); p.lineTo(x2, y2);
        if (l > 0) {
          const sp = (A / n) * (0.35 + P.chaos * 1.2) * (0.6 + V.hash(key, l, seed));
          branch(x2, y2, ang - sp, len * 0.6, l - 1, key * 2);
          branch(x2, y2, ang + sp, len * 0.6, l - 1, key * 2 + 1);
        } else if (V.hash(key, seed, 3) < 0.22) tips.push(x2, y2);
      };
      for (let i = 0; i < n; i++) {
        const th = (A * (i + 0.5)) / n, wob = 0.5 + 0.5 * Math.sin(T * 0.7 + i * (0.9 + P.chaos * 5));
        let len = 0.25 + 0.6 * (wob * (1 - P.chaos) + V.hash(i, seed, 11) * P.chaos);
        if (spec) len = len * (1 - o.react) + (0.08 + 0.92 * spec[i]) * o.react;
        branch(Math.cos(th) * r0, Math.sin(th) * r0, th, len * R * (lv ? 0.52 : 0.92), lv, i + 1);
      }
      ctx.strokeStyle = ink(0.85); ctx.stroke(p);
      const s = o.lw * 2.5 + o.e * o.lw * 4;
      o.tint(0, 1, true); ctx.fillStyle = ink(0.95);
      for (let i = 0; i < tips.length; i += 2) ctx.fillRect(tips[i] - s / 2, tips[i + 1] - s / 2, s, s);
    } },

    { name: 'Rings', clip: true, draw(ctx, o) {
      const { A, P, seed, T, U } = o, g = 1.08 + (1 - P.density) * 0.3, segs = 1 + Math.round(P.depth * 11);
      const tt = T * 0.5, f = tt - Math.floor(tt), base = Math.floor(tt), beat = V.mod(Math.floor(o.b), 8);
      const main = new Path2D(), hl = new Path2D();
      for (let i = 0; i < 120; i++) {
        const r = U * 5 * Math.pow(g, i + f) * o.scale;
        if (r > o.Rmax) break;
        const id = i - base, rot = (V.hash(id, 1, seed) - 0.5) * P.chaos * A * 2, p = V.mod(id, 8) === beat ? hl : main;
        for (let s = 0; s < segs; s++) {
          if (V.hash(id, s, seed) < P.chaos * 0.6) continue;
          const a0 = (A * s) / segs + rot, a1 = a0 + (A / segs) * (0.92 - 0.35 * V.hash(id, s, 9) * P.chaos);
          p.moveTo(r * Math.cos(a0), r * Math.sin(a0)); p.arc(0, 0, r, a0, a1);
        }
      }
      ctx.strokeStyle = ink(0.6); ctx.stroke(main);
      o.tint(0, 1, true); ctx.strokeStyle = ink(0.45 + 0.55 * o.e); ctx.stroke(hl);
    } },

    { name: 'Grid', clip: true, draw(ctx, o) {
      const { A, P, seed, T } = o, maxD = 1 + Math.round(P.depth * 6), rate = 0.5 + P.chaos * 3.5, pS = 0.5 + P.density * 0.48;
      const minS = Math.max(6, o.U * 9), main = new Path2D(), fills = new Path2D();
      const cell = (r0, r1, a0, a1, d, key) => {
        const phase = Math.floor((T * rate) / 4 + V.hash(key, d, 7) * 4);
        const p = d === 0 ? 1 : pS * Math.pow(0.86, d);
        if (d < maxD && r1 - r0 > minS * 2 && r1 * (a1 - a0) > minS * 2 && V.hash(key, d, phase + seed * 131) < p) {
          const rm = Math.sqrt(r0 * r1), am = (a0 + a1) / 2;
          cell(r0, rm, a0, am, d + 1, key * 4); cell(r0, rm, am, a1, d + 1, key * 4 + 1);
          cell(rm, r1, a0, am, d + 1, key * 4 + 2); cell(rm, r1, am, a1, d + 1, key * 4 + 3);
        } else {
          polar(main, r0, r1, a0, a1);
          if (V.hash(key, d, phase * 3 + seed) < 0.06 + P.chaos * 0.1) {
            const ir = (r1 - r0) * 0.12, ia = ((a1 - a0) * 0.12);
            polar(fills, r0 + ir, r1 - ir, a0 + ia, a1 - ia);
          }
        }
      };
      const roots = Math.max(1, Math.ceil(A / (TAU / 8)));
      for (let j = 0; j < roots; j++) cell(o.R * 0.05, o.Rmax, (A * j) / roots, (A * (j + 1)) / roots, 0, j + 1);
      ctx.strokeStyle = ink(0.8); ctx.stroke(main);
      o.tint(0, 1, true); ctx.fillStyle = ink(0.2 + 0.75 * o.e); ctx.fill(fills);
    } },

    { name: 'Chords', clip: false, max: 2, draw(ctx, o) {
      const { P, seed, T } = o, N = Math.round(60 + P.density * 300), layers = 1 + Math.round(P.depth * 3), R = o.R * 0.92;
      for (let l = 0; l < layers; l++) {
        const k = 2 + V.mod(T * 0.04 + seed * 7.31 + l * (0.5 + P.chaos * 3), 60), p = new Path2D();
        for (let i = 0; i < N; i++) {
          const a1 = (i / N) * TAU, a2 = (((i * k) % N) / N) * TAU;
          p.moveTo(R * Math.cos(a1), R * Math.sin(a1)); p.lineTo(R * Math.cos(a2), R * Math.sin(a2));
        }
        o.tint(l, layers); ctx.strokeStyle = ink((0.18 + 0.4 * o.e) / Math.sqrt(layers)); ctx.stroke(p);
      }
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.strokeStyle = ink(0.5); ctx.stroke();
    } },

    { name: 'Weave', clip: true, draw(ctx, o) {
      const { P, seed, T } = o, AA = o.A > Math.PI * 0.75 ? Math.PI / 2 : o.A, reps = Math.max(1, Math.round(o.A / AA));
      const n = Math.round(10 + P.density * 60), layers = 1 + Math.round(P.depth * 3), paths = Array.from({ length: layers }, () => new Path2D());
      const ca = Math.cos(AA), sa = Math.sin(AA);
      for (let rep = 0; rep < reps; rep++) {
        const cr = Math.cos(rep * AA), sr = Math.sin(rep * AA), rot = (x, y) => [x * cr - y * sr, x * sr + y * cr];
        for (let l = 0; l < layers; l++) {
          const p = paths[l], rr = o.R * 0.95 * (1 - l * 0.2), sh = T * 0.6 * (l % 2 ? -1 : 1) + V.hash(l, seed, 5) * n;
          for (let i = 0; i <= n; i++) {
            const jit = (V.hash(i, l, seed) - 0.5) * P.chaos * 0.3;
            const ri = rr * (i / n), rj = rr * V.clamp(V.mod(n - i + sh, n) / n + jit);
            const [x1, y1] = rot(ri, 0), [x2, y2] = rot(rj * ca, rj * sa);
            p.moveTo(x1, y1); p.lineTo(x2, y2);
          }
        }
      }
      paths.forEach((p, l) => { o.tint(l, layers); ctx.strokeStyle = ink(0.32 + 0.4 * o.e); ctx.stroke(p); });
    } },

    { name: 'Bits', clip: true, draw(ctx, o) {
      const { A, P, seed, T } = o, nr = 6 + Math.round(P.density * 26), ns = Math.max(1, Math.round((4 + P.density * 44) / o.sym));
      const rule = Math.floor(P.depth * 3.999), n = Math.floor(T * 8), scan = V.mod(n, nr);
      const rIn = o.R * 0.05, dr = (o.Rmax - rIn) / nr, da = A / ns;
      for (let y = 0; y < nr; y++) {
        const p = new Path2D();
        for (let x = 0; x < ns; x++) {
        let on;
        if (rule === 0) on = ((x + (n >> 3)) & (y + n)) === 0;
        else if (rule === 1) on = (((x ^ y) + n) & 8) !== 0;
        else if (rule === 2) on = (((x * y + n) >> 2) & 1) === 1;
        else on = (x ^ (y + (n >> 1))) % 5 === 0;
        if (V.hash(y, x, seed + (n >> 4)) < P.chaos * 0.25) on = !on;
        if (y === scan) on = !on;
        if (on) polar(p, rIn + y * dr + 1, rIn + (y + 1) * dr - 1, x * da + 0.004, (x + 1) * da - 0.004);
        }
        o.tint(y, nr, y === scan); ctx.fillStyle = ink(0.85); ctx.fill(p);
      }
    } },

    /* phyllotaxis: n squares at the golden angle; Chaos detunes the angle so the spiral arms bend and swap */
    { name: 'Spiral', clip: false, max: 1, draw(ctx, o) {
      const { P, T } = o, n = Math.round(150 + P.density * 1600), ga = 2.39996323 + P.chaos * 0.03 * Math.sin(T * 0.06);
      const s = o.lw * (1.2 + P.depth * 5), arm = o.sym + 1, step = Math.floor(T * 2), p = new Path2D(), hl = new Path2D();
      for (let i = 1; i < n; i++) {
        const r = o.R * 1.05 * Math.sqrt(i / n), a = i * ga, x = r * Math.cos(a), y = r * Math.sin(a);
        const big = V.mod(i - step, arm) === 0, q = big ? s * (1.6 + o.e) : s * (0.4 + 0.6 * Math.sqrt(i / n));
        (big ? hl : p).rect(x - q / 2, y - q / 2, q, q);
      }
      ctx.fillStyle = ink(0.55); ctx.fill(p);
      o.tint(0, 1, true); ctx.fillStyle = ink(0.95); ctx.fill(hl);
    } },

    /* harmonograph: two decaying pendulums per axis, frequency ratios from the seed, phases from time */
    { name: 'Harmono', clip: false, max: 3, draw(ctx, o) {
      const { P, seed, T } = o, h = (k) => V.hash(seed, k, 21);
      const f = [2 + Math.floor(h(1) * 4), 1 + Math.floor(h(2) * 5), 2 + Math.floor(h(3) * 4), 1 + Math.floor(h(4) * 5)].map((v, i) => v + (h(5 + i) - 0.5) * P.chaos * 0.06);
      const ph = [T * 0.11, T * 0.07 + 1, T * 0.05 + 2, T * 0.13 + 3], N = Math.round(600 + P.density * 3400), span = 40, damp = 0.01 + P.depth * 0.09, R = o.R * 0.47;
      const CH = 12; // the pen line is drawn in 12 chunks so its colour can travel along it
      for (let c = 0; c < CH; c++) {
        ctx.beginPath();
        for (let i = Math.floor((c * N) / CH); i <= Math.floor(((c + 1) * N) / CH); i++) {
          const t = (i / N) * span, d = Math.exp(-damp * t);
          const x = R * d * (Math.sin(f[0] * t + ph[0]) + Math.sin(f[1] * t + ph[1]));
          const y = R * d * (Math.sin(f[2] * t + ph[2]) + Math.sin(f[3] * t + ph[3]));
          i === Math.floor((c * N) / CH) ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        o.tint(c, CH); ctx.strokeStyle = ink(0.35 + 0.4 * o.e); ctx.stroke();
      }
    } },

    /* Cantor rings: ring k holds the k-th Cantor level; rings turn like gears, alternate directions */
    { name: 'Cantor', clip: true, draw(ctx, o) {
      const { A, P, seed, T } = o, rows = 3 + Math.round(P.density * 7), maxLv = 2 + Math.round(P.depth * 7);
      const rIn = o.R * 0.1, bh = (o.Rmax - rIn) / rows;
      for (let k = 0; k < rows; k++) {
        const p = new Path2D();
        const lv = Math.min(k, maxLv), r0 = rIn + k * bh, r1 = r0 + bh * (0.35 + 0.25 * o.e);
        const sh = V.mod(T * 0.04 * (k + 1) * (k % 2 ? -1 : 1) * A, A), segs = [];
        const rec = (a, len, l, key) => {
          if (l === 0 || len * r1 < 3) { if (V.hash(key, k, seed) >= P.chaos * 0.4) segs.push(a, len); return; }
          rec(a, len / 3, l - 1, key * 2); rec(a + (2 * len) / 3, len / 3, l - 1, key * 2 + 1);
        };
        rec(0, A, lv, 1);
        for (let i = 0; i < segs.length; i += 2) for (const off of [sh, sh - A]) {
          const a0 = segs[i] + off, a1 = a0 + Math.max(segs[i + 1], 0.002);
          if (a1 > 0 && a0 < A) polar(p, r0, r1, a0, a1);
        }
        o.tint(k, rows); ctx.fillStyle = ink(0.9); ctx.fill(p);
      }
    } },

    /* elementary cellular automaton on rings: newest generation at the centre, history scrolls outward */
    { name: 'Automata', clip: true, draw(ctx, o) {
      const { A, P, seed, T } = o, RULES = [30, 90, 110, 150, 105, 22, 126, 60, 73, 45];
      const w = Math.max(6, Math.round((16 + P.density * 120) / Math.sqrt(o.sym))), nr = 10 + Math.round(P.depth * 30);
      const rule = RULES[Math.floor(V.hash(seed, 1, 77) * RULES.length)], g = Math.floor(T * 4), key = `${rule}|${w}|${seed}`;
      if (ca.key !== key || g < ca.gen - nr || g - ca.gen > 300) {
        const row = new Uint8Array(w);
        if (P.chaos < 0.15) row[w >> 1] = 1; else for (let i = 0; i < w; i++) row[i] = V.hash(i, seed, 5) < P.chaos * 0.6 ? 1 : 0;
        Object.assign(ca, { key, gen: g - nr, rows: [row] }); // pre-run so the history fills the screen at once
      }
      while (ca.gen < g) {
        const a = ca.rows[ca.rows.length - 1], b = new Uint8Array(w);
        for (let i = 0; i < w; i++) b[i] = (rule >> ((a[(i + w - 1) % w] << 2) | (a[i] << 1) | a[(i + 1) % w])) & 1;
        ca.rows.push(b);
        if (ca.rows.length > 64) ca.rows.shift();
        ca.gen++;
      }
      const rIn = o.R * 0.06, dr = (o.Rmax - rIn) / nr, da = A / w;
      for (let k = 0; k < nr && k < ca.rows.length; k++) {
        const row = ca.rows[ca.rows.length - 1 - k], r0 = rIn + k * dr, p = new Path2D();
        for (let i = 0; i < w; i++) if (row[i]) polar(p, r0 + 0.5, r0 + dr - 0.5, i * da, (i + 1) * da);
        o.tint(ca.gen - k, nr); ctx.fillStyle = ink(0.88); ctx.fill(p); // colour belongs to the generation, so it travels outward
      }
      o.tint(0, 1);
      ctx.font = V.font(18); ctx.fillStyle = ink(0.5);
      ctx.fillText(`RULE ${rule}`, rIn + 4, -4);
    } },

    /* Hilbert curve, faint in full, with a bright pen running along it */
    { name: 'Curve', clip: false, max: 4, draw(ctx, o) {
      const { P, seed, T } = o, ord = Math.min(o.sym > 1 ? 5 : 6, 2 + Math.round(P.depth * 4)), n = 1 << ord, N = n * n, S = o.R * 1.25, c = S / n;
      const pts = new Float32Array(N * 2);
      for (let d = 0; d < N; d++) {
        let x = 0, y = 0, t = d;
        for (let s = 1; s < n; s *= 2) {
          const rx = 1 & (t / 2), ry = 1 & (t ^ rx);
          if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; }
          x += s * rx; y += s * ry; t = Math.floor(t / 4);
        }
        const j = P.chaos * c * 0.4;
        pts[2 * d] = -S / 2 + (x + 0.5) * c + (V.hash(d, 1, seed) - 0.5) * j;
        pts[2 * d + 1] = -S / 2 + (y + 0.5) * c + (V.hash(d, 2, seed) - 0.5) * j;
      }
      const seg = (a, b) => { ctx.beginPath(); for (let d = a; d <= b; d++) { const i = V.mod(d, N); d === a ? ctx.moveTo(pts[2 * i], pts[2 * i + 1]) : ctx.lineTo(pts[2 * i], pts[2 * i + 1]); if (i === N - 1 && d < b) { ctx.stroke(); ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); } } ctx.stroke(); };
      ctx.strokeStyle = ink(0.22); seg(0, N - 1);
      const len = Math.max(2, Math.round((0.04 + P.density * 0.4) * N)), head = Math.floor((T * N) / 16);
      o.tint(0, 1, true); ctx.strokeStyle = ink(0.95); seg(head - len, head);
      const i = V.mod(head, N), q = o.lw * (3 + 4 * o.e);
      ctx.fillStyle = ink(1); ctx.fillRect(pts[2 * i] - q / 2, pts[2 * i + 1] - q / 2, q, q);
    } },

    /* moiré: 2–4 sets of concentric circles whose centres orbit each other */
    { name: 'Moiré', clip: false, max: 1, draw(ctx, o) {
      const { P, T } = o, sets = 2 + Math.round(P.depth), gap = Math.max(3, o.U * (6 + (1 - P.density) * 22) * o.scale);
      ctx.strokeStyle = ink(0.7);
      for (let s = 0; s < sets; s++) {
        const a = T * 0.05 * (1 + s * 0.37) + (s * TAU) / sets, d = o.R * (0.08 + P.chaos * 0.4) * (s ? 1 : 0.3);
        const cx = d * Math.cos(a), cy = d * Math.sin(a * (1 + P.chaos)), p = new Path2D();
        for (let r = gap; r < o.Rmax + d; r += gap) { p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, TAU); }
        o.tint(s, sets); ctx.strokeStyle = ink(0.7); ctx.stroke(p);
      }
    } },

    /* Sierpinski triangles in the wedge; holes re-roll with Chaos, centre triangles flash on the beat */
    { name: 'Sierpinski', clip: true, draw(ctx, o) {
      const { P, seed, T } = o, AA = o.A > Math.PI / 2.5 ? Math.PI / 3 : o.A, reps = Math.max(1, Math.round(o.A / AA));
      const cap = Math.max(2, Math.floor(Math.log(3000 / (o.sym * reps)) / Math.log(3))); // ≤ ~3000 triangles in all
      const maxD = Math.min(cap, 1 + Math.round(P.depth * 6)), R = o.R * (0.9 + P.density * 0.6), phase = Math.floor(T / 2), p = new Path2D(), f = new Path2D();
      const tri = (pa, ax, ay, bx, by, cx, cy) => { pa.moveTo(ax, ay); pa.lineTo(bx, by); pa.lineTo(cx, cy); pa.closePath(); };
      const rec = (ax, ay, bx, by, cx, cy, d, key) => {
        if (d >= maxD || V.hash(key, d, seed + phase) < P.chaos * 0.25 * d / maxD) { tri(p, ax, ay, bx, by, cx, cy); return; }
        const abx = (ax + bx) / 2, aby = (ay + by) / 2, bcx = (bx + cx) / 2, bcy = (by + cy) / 2, cax = (cx + ax) / 2, cay = (cy + ay) / 2;
        if (V.hash(key, d, 3 + seed) < 0.12 + P.density * 0.1) tri(f, abx, aby, bcx, bcy, cax, cay);
        rec(ax, ay, abx, aby, cax, cay, d + 1, key * 3); rec(abx, aby, bx, by, bcx, bcy, d + 1, key * 3 + 1); rec(cax, cay, bcx, bcy, cx, cy, d + 1, key * 3 + 2);
      };
      for (let r = 0; r < reps; r++) {
        const a0 = r * AA, a1 = a0 + AA;
        rec(0, 0, R * Math.cos(a0), R * Math.sin(a0), R * Math.cos(a1), R * Math.sin(a1), 0, r + 1);
      }
      ctx.strokeStyle = ink(0.8); ctx.stroke(p);
      o.tint(0, 1, true); ctx.fillStyle = ink(0.15 + 0.8 * o.e); ctx.fill(f);
    } },

    /* wobbling rings: each ring bends by a harmonic that is a multiple of Symmetry; with audio on, each
       ring's bend follows one band of the spectrum */
    { name: 'Waves', clip: false, max: 1, draw(ctx, o) {
      const { P, seed, T } = o, n = 6 + Math.round(P.density * 40), k = o.sym * (1 + Math.round(P.depth * 3));
      const spec = V.audio.on ? V.audio.spectrum(n) : null, M = 240, rIn = o.R * 0.12, dr = (o.R * 1.1 - rIn) / n;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        const r = rIn + i * dr, ph = T * 0.25 * (i % 2 ? 1 : -1) + i * 0.4;
        let amp = dr * (0.25 + 1.4 * (0.5 + 0.5 * Math.sin(T * 0.3 + i * 0.5)));
        if (spec) amp = amp * (1 - o.react) + dr * 2.2 * spec[i] * o.react;
        const k2 = 1 + Math.floor(V.hash(i, seed, 8) * 5);
        for (let j = 0; j <= M; j++) {
          const a = (j / M) * TAU, rr = r + amp * Math.sin(k * a + ph) + P.chaos * dr * 0.8 * Math.sin(k2 * o.sym * a - ph * 1.7);
          j ? ctx.lineTo(rr * Math.cos(a), rr * Math.sin(a)) : ctx.moveTo(rr * Math.cos(a), rr * Math.sin(a));
        }
        o.tint(i, n); ctx.strokeStyle = ink(0.75); ctx.stroke();
      }
    } },
  ];
  const ca = { key: '', gen: 0, rows: [] }; // Automata history


  V.register({
    pack: 'gen', name: 'Generator',
    init(F) { prevB = F.b; },
    click() { G.mutate(); },
    inverted() { return G.p.invert; },
    glitch(F) {
      const g = (G.live || G.p).glitch, A = V.audio;
      if (!F.running || !g) return 0;
      const pr = g * g * 0.06 + (A.on && A.hit > 0.9 ? g * 0.5 : 0);
      return Math.random() < pr ? 0.08 + g * 0.5 : 0;
    },
    draw(ctx, F) {
      const { W, H, U, b, dt } = F, A = V.audio;
      if (prevB === null || b < prevB) prevB = b;
      const db = Math.min(1, b - prevB);
      prevB = b;
      const P = G.compute(b), react = A.on ? A.react : 0;
      P.chaos = V.clamp(P.chaos + react * A.high * 0.35);
      if (A.on && A.hits !== lastHits) { lastHits = A.hits; if (V.hash(A.hits, 3, 9) < P.chaos * react) bump++; }
      G.live = P;
      const sm = G.speedMul(P.speed), sd = P.spin - 0.5;
      T += db * sm;
      spin += db * sd * 0.7 * sm + dt * react * A.mid * 0.5 * (sd < 0 ? -1 : 1);
      const sym = 1 + Math.round(P.sym * 11), form = FORMS[P.form];
      const period = 4 * 2 ** Math.round((1 - P.chaos) * 4); // re-roll every 1–16 bars
      const seed = G.p.seed * 1000 + bump + Math.floor(b / period);
      V.fade(ctx, 1 - P.trails * 0.93);
      const scale = 2 ** ((P.zoom - 0.5) * 2) * (1 + F.e * 0.04 + react * A.bass * 0.18);
      const R = Math.min(W, H) * 0.5 * scale, Rmax = Math.hypot(W, H) * 0.5 + 4;
      const lw = Math.max(1, U * (0.7 + P.weight ** 1.6 * 9) * (1 + react * A.bass * 0.8));
      const Aw = TAU / sym, copies = Math.min(sym, form.max || 99);
      const col = V.colour.apply(F, P, db, sm, react); // core/colour.js
      let kT = 0, kI = 0; // the copy being drawn, so layer tints can offset from it
      const o = { A: Aw, R, Rmax, T, P, seed, lw, e: F.e, b, U, sym, react, scale,
        tint: (i, n, acc) => { st.color = col(V.mod(kT + i / Math.max(1, n), 1), kI + i, acc); } };
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.rotate(spin);
      ctx.lineWidth = lw; ctx.lineJoin = 'miter';
      for (let k = 0; k < copies; k++) {
        kT = k / copies; kI = k;
        st.color = col(kT, k, false);
        ctx.save();
        if (G.p.mirror && k % 2) { ctx.rotate((k + 1) * Aw); ctx.scale(1, -1); } else ctx.rotate(k * Aw);
        if (form.clip && sym > 1) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, Rmax, -0.002, Aw + 0.002); ctx.closePath(); ctx.clip(); }
        form.draw(ctx, o);
        ctx.restore();
      }
      ctx.restore();
      V.untint(); // beat FX and the label use the base colour
      ctx.font = V.font(22); ctx.fillStyle = ink(0.65);
      ctx.fillText(`${form.name.toUpperCase()} ×${sym}${G.p.mirror ? ' MIRROR' : ''} · SEED ${V.mod(seed, 10000)}${A.on ? ` · ${A.kind.toUpperCase()}` : ''}`, 16 * U + 4, 34 * U + 10);
    },
  });
})();
