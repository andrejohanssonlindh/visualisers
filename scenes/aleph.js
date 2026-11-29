/* Pack "aleph": the six original line scenes. */
(function () {
  const V = window.VIS, st = V.state, ink = V.ink;

  V.register({ pack: 'aleph', name: 'Quadtree', draw(ctx, F) {
    const { W, H, U, b, e } = F;
    V.fade(ctx, 1);
    const s = Math.max(W, H), ox = (W - s) / 2, oy = (H - s) / 2, bar = Math.floor(b);
    const fills = [], hatch = [];
    ctx.beginPath();
    const q = (x, y, sz, d, key) => {
      const p = d === 0 ? 1 : 0.78 - d * 0.085;
      const phase = Math.floor((b + V.hash(key, d, 7) * 4) / 2);
      if (d < 7 && sz > 6 && V.hash(key, d, phase) < p) {
        const h = sz / 2;
        q(x, y, h, d + 1, key * 4); q(x + h, y, h, d + 1, key * 4 + 1);
        q(x, y + h, h, d + 1, key * 4 + 2); q(x + h, y + h, h, d + 1, key * 4 + 3);
      } else {
        ctx.rect(x, y, sz, sz);
        const r = V.hash(key, d, bar);
        if (r < 0.07) fills.push([x, y, sz]); else if (r < 0.2) hatch.push([x, y, sz]);
      }
    };
    q(ox, oy, s, 0, 1);
    ctx.lineWidth = Math.max(1, U * 1.2); ctx.strokeStyle = ink(0.85); ctx.stroke();
    fills.forEach(([x, y, sz], i) => { V.tint(i, fills.length, i % 3 === 0); ctx.fillStyle = ink(0.15 + 0.8 * e); ctx.fillRect(x + 2, y + 2, sz - 4, sz - 4); });
    V.tint(1, 3);
    ctx.beginPath();
    for (const [x, y, sz] of hatch) for (let i = 1; i < 6; i++) {
      const k = (sz * i) / 6;
      ctx.moveTo(x + k, y); ctx.lineTo(x, y + k); ctx.moveTo(x + sz, y + k); ctx.lineTo(x + k, y + sz);
    }
    ctx.lineWidth = Math.max(1, U * 0.7); ctx.strokeStyle = ink(0.5); ctx.stroke();
  } });

  V.register({ pack: 'aleph', name: 'Line fans', draw(ctx, F) {
    const { W, H, U, b, e } = F;
    V.fade(ctx, 0.35);
    const n = st.Q ? 48 : 96;
    const px = W * (0.5 + 0.42 * Math.sin(b * 0.23)), py = H * (0.5 + 0.38 * Math.sin(b * 0.31 + 1));
    const qx = W - px, qy = H - py;
    ctx.lineWidth = Math.max(1, U * 0.8);
    for (let side = 0; side < 2; side++) { // the two focal points get their own colours
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * W, y = (i / n) * H;
        if (side === 0) { ctx.moveTo(x, 0); ctx.lineTo(px, py); ctx.moveTo(W, y); ctx.lineTo(px, py); }
        else { ctx.moveTo(x, H); ctx.lineTo(qx, qy); ctx.moveTo(0, y); ctx.lineTo(qx, qy); }
      }
      V.tint(side, 2); ctx.strokeStyle = ink(0.3 + 0.45 * e); ctx.stroke();
    }
    V.untint();
  } });

  V.register({ pack: 'aleph', name: 'Cantor dust', draw(ctx, F) {
    const { W, H, U, b, e } = F;
    V.fade(ctx, 1);
    const f = ((Math.floor(b) % 4) + V.easeOut(b % 1)) / 4, z = Math.pow(3, f);
    const rows = 9, rowH = H / rows, m = W * 0.08, span = W - 2 * m, X = (u) => m + u * z * span;
    const rec = (a, len, k) => {
      if (k > rows + 1) return;
      const x0 = X(a), x1 = X(a + len);
      if (x0 > W || x1 < 0) return;
      const y = (k - f) * rowH + rowH * 0.25;
      V.tint(k + Math.floor(b / 4), 10); ctx.fillStyle = ink(0.92); // colour follows the level, so it scrolls up with it
      if (y > -rowH) ctx.fillRect(x0, y, Math.max(1, x1 - x0), rowH * (0.3 + 0.2 * e));
      rec(a, len / 3, k + 1); rec(a + (2 * len) / 3, len / 3, k + 1);
    };
    rec(0, 1, 0);
    V.untint();
    ctx.font = V.font(26); ctx.fillStyle = ink(0.6);
    for (let k = 0; k <= rows + 1; k++) {
      const y = (k - f) * rowH + rowH * 0.2;
      if (y > 0 && y < H) ctx.fillText(`2^${k} = ${2 ** k}`, 8 * U + 4, y);
    }
  } });

  V.register({ pack: 'aleph', name: 'Times table', draw(ctx, F) {
    const { W, H, U, b, e } = F;
    V.fade(ctx, 0.22);
    const N = st.Q ? 160 : 300, k = 2 + ((b * 0.045) % 60), R = Math.min(W, H) * 0.43, cx = W / 2, cy = H / 2, rot = b * 0.02;
    ctx.lineWidth = Math.max(1, U * 0.9);
    const CH = 12; // chords in 12 runs round the circle, each its own colour
    for (let c = 0; c < CH; c++) {
      ctx.beginPath();
      for (let i = Math.floor((c * N) / CH); i < Math.floor(((c + 1) * N) / CH); i++) {
        const a1 = (i / N) * Math.PI * 2 + rot, a2 = (((i * k) % N) / N) * Math.PI * 2 + rot;
        ctx.moveTo(cx + R * Math.cos(a1), cy + R * Math.sin(a1));
        ctx.lineTo(cx + R * Math.cos(a2), cy + R * Math.sin(a2));
      }
      V.tint(c, CH); ctx.strokeStyle = ink(0.22 + 0.4 * e); ctx.stroke();
    }
    V.untint();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.strokeStyle = ink(0.5); ctx.stroke();
    ctx.font = V.font(26); ctx.fillStyle = ink(0.7);
    ctx.fillText(`i → ${k.toFixed(3)}·i mod ${N}`, cx - R, cy - R - 10 * U);
  } });

  V.register({ pack: 'aleph', name: 'Bit counter', draw(ctx, F) {
    const { W, H, b, lb } = F;
    V.fade(ctx, 1);
    const cell = Math.max(st.Q ? 4 : 6, Math.round(Math.min(W, H) / (st.Q ? 60 : 90)));
    const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell), n = Math.floor(b * 8), rule = Math.floor(lb / 4) % 4, scan = n % rows;
    for (let y = 0; y < rows; y++) {
      V.tint(Math.floor((y * 12) / rows), 12, y === scan); // 12 colour bands down the screen, scan line accented
      ctx.fillStyle = y === scan ? ink(1) : ink(0.82);
      for (let x = 0; x < cols; x++) {
        let on;
        if (rule === 0) on = ((x + (n >> 3)) & (y + n)) === 0;
        else if (rule === 1) on = (((x ^ y) + n) & 32) !== 0;
        else if (rule === 2) on = (((x * y + n) >> 4) & 1) === 1;
        else on = (x ^ (y + (n >> 1))) % 9 === 0;
        if (y === scan) on = !on;
        if (on) ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
      }
    }
    V.untint();
  } });

  V.register({ pack: 'aleph', name: 'Tunnel', draw(ctx, F) {
    const { W, H, U, b, e } = F;
    V.fade(ctx, 0.5);
    const f = (b * 0.5) % 1, cx = W / 2 + Math.sin(b * 0.2) * W * 0.06, cy = H / 2 + Math.cos(b * 0.17) * H * 0.06;
    const diag = Math.hypot(W, H), beatIdx = Math.floor(b) % 8;
    for (let i = 0; i < 60; i++) {
      const s = U * 6 * Math.pow(1.17, i + f);
      if (s > diag * 1.2) break;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate((i - Math.floor(b * 0.5)) * 0.11 + b * 0.05);
      ctx.lineWidth = Math.max(1, s * 0.008);
      const id = i - Math.floor(b * 0.5); // the square's own identity, so its colour travels outward with it
      V.tint(id, 12, i % 8 === beatIdx);
      ctx.strokeStyle = ink(i % 8 === beatIdx ? 0.4 + 0.6 * e : 0.55);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
    V.untint();
  } });
})();
