/* VIS.colour: the colour engine shared by the Generator and the Aleph pack. Settings live in VIS.gen.p
   (Color, Hue, cmode) and are set from the Knobs panel.
   Modes: Mono (white), Hue (one hue), Duo (complementary pair on alternate copies/layers), Rainbow (hue
   spread over copies and layers), Music (a narrower spread whose hue moves by itself).
   Color = saturation (0 = the original white), Hue = base hue; Drift wanders both.
   Music mode with audio on: the spectral balance (bass ↔ treble) bends the hue by up to ±0.2, and drum
   hits kick it along the colour wheel (how often and how far grows with Chaos). Without audio it creeps
   each beat and steps on every bar. In every mode bass brightens the colour a little.
   Accents (filled squares, pens, highlighted rings) sit a third of the way round the wheel; in Duo they
   are a lighter shade of the pair.
   Per frame: VIS.colour.apply(F, P, db, sm, react) builds the palette and sets the base colour. Scenes then
   call VIS.tint(i, n, accent) to colour element i of n (a no-op when colour is off for that scene). */
(function () {
  const V = window.VIS, st = V.state;
  const hsl = (h, s, l) => {
    h = V.mod(h, 1);
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  };
  const EGA_BY_HUE = [4, 2, 3, 0, 5, 1]; // red, yellow, green, cyan, blue, magenta → VIS.EGA indices
  let hueNow = 0, hueTarget = 0, cent = 0.5, lastBar = -1, lastHits = 0, lastNow = 0;
  const K = (V.colour = { cur: null, base: [242, 242, 242] });

  K.make = (P, F, db, sm, react) => {
    const A = V.audio, cm = V.gen.p.cmode ?? 4, sat = cm === 0 ? 0 : P.color;
    if (F.now !== lastNow) { // the hue state moves once per frame, however many callers
      lastNow = F.now;
      if (cm === 4) {
        if (A.on && react) {
          const s = A.bass + A.mid + A.high + 1e-3;
          cent += ((A.mid * 0.5 + A.high) / s - cent) * (1 - Math.exp(-F.dt * 2));
          if (A.hits !== lastHits) { lastHits = A.hits; if (V.hash(A.hits, 7, 3) < 0.2 + P.chaos * 0.5) hueTarget += 0.08 + 0.25 * P.chaos; }
        } else {
          const bar = Math.floor(F.b / 4);
          if (bar !== lastBar) { if (lastBar >= 0 && bar > lastBar) hueTarget += 0.05 + 0.1 * P.chaos; lastBar = bar; }
          hueTarget += db * 0.004 * sm;
        }
      }
      hueNow += (hueTarget - hueNow) * (1 - Math.exp(-F.dt * 4));
    }
    const baseH = P.hue + (cm === 4 ? hueNow + (A.on ? (cent - 0.5) * 0.4 * react : 0) : 0);
    const spread = [0, 0, 0, 1, 0.3][cm];
    const light = Math.min(0.97, 0.95 - 0.42 * sat + (A.on ? react * A.bass * 0.08 : 0));
    return (t, idx, acc) => {
      const duo = cm === 2, h = baseH + (duo ? V.mod(idx, 2) * 0.5 : spread * t) + (acc && !duo ? 0.33 : 0);
      if (st.Q) return sat < 0.15 ? [255, 255, 255] : V.EGA[EGA_BY_HUE[Math.floor(V.mod(h + 1 / 12, 1) * 6)]];
      return acc && duo ? hsl(h, sat * 0.7, Math.min(0.9, light + 0.2)) : hsl(h, sat, light);
    };
  };
  K.apply = (F, P, db, sm, react) => {
    K.cur = K.make(P, F, db, sm, react);
    K.base = st.color = K.cur(0, 0, false);
    V.gen.swatch = `rgb(${K.base.join(',')})`;
    return K.cur;
  };
  K.off = () => { K.cur = null; };
  V.tint = (i, n = 1, acc = false) => { if (K.cur) st.color = K.cur(V.mod(i / Math.max(1, n), 1), i, acc); };
  V.untint = () => { if (K.cur) st.color = K.base; };

  /* Triage colours for the triage pack: priority 1 red, 2 orange, 3 yellow, 4 green, 5 blue (the five-level
     scale of RETTS and MTS). On whenever the colour mode isn't Mono; the engine sets K.tri and K.triBase
     each frame. V.prio(k, n) colours class k of n: with n ≠ 5 it interpolates along red → blue, so K = 2…9
     still runs from most to least urgent. V.unprio() goes back to the scene's own colour. */
  const TRI = [[235, 50, 60], [255, 140, 30], [250, 215, 50], [60, 190, 90], [60, 130, 235]];
  const TRI_Q = [[255, 85, 85], [170, 85, 0], [255, 255, 85], [85, 255, 85], [85, 85, 255]]; // EGA light red, brown, yellow, green, blue
  K.tri = false; K.triBase = [242, 242, 242];
  K.prioColour = (k, n = 5) => {
    const pal = st.Q ? TRI_Q : TRI, t = n <= 1 ? 0 : (V.clamp((k - 1) / (n - 1)) * 4), i = Math.min(3, Math.floor(t)), f = t - i;
    return pal[i].map((c, j) => Math.round(c + (pal[i + 1][j] - c) * f));
  };
  V.prio = (k, n = 5) => { if (K.tri) st.color = K.prioColour(k, n); };
  V.unprio = () => { if (K.tri) st.color = K.triBase; };
})();
