/* VIS.gen: the Generator's settings (base knob values; drift is added per frame by G.compute).
   VIS.ui: the hidable knob panel (G key / Knobs button), which also holds the audio input controls.
   H hides every control for a clean picture. */
(function () {
  const V = window.VIS;
  // same order as the FORMS list in scenes/gen.js
  const CMODES = ['Mono', 'Hue', 'Duo', 'Rainbow', 'Music'];
  const FORMS = ['Rays', 'Rings', 'Grid', 'Chords', 'Weave', 'Bits', 'Spiral', 'Harmono', 'Cantor', 'Automata', 'Curve', 'Moiré', 'Sierpinski', 'Waves'];
  const speedMul = (v) => 2 ** ((v - 0.5) * 4);
  const pct = (v) => Math.round(v * 100);
  const KNOBS = [
    { k: 'density', label: 'Density', def: 0.5, drift: 1, tip: 'how many lines, rings or cells' },
    { k: 'depth', label: 'Depth', def: 0.5, drift: 1, tip: 'branching / recursion / layers' },
    { k: 'sym', label: 'Symmetry', def: 5 / 11, drift: 0.5, fmt: (v) => 1 + Math.round(v * 11), tip: 'kaleidoscope copies (1–12)' },
    { k: 'spin', label: 'Spin', def: 0.56, drift: 0.6, fmt: (v) => ((v - 0.5) * 2).toFixed(2), tip: 'rotation; middle = still' },
    { k: 'speed', label: 'Speed', def: 0.5, drift: 0.4, fmt: (v) => '×' + speedMul(v).toFixed(2), tip: 'motion, in beats' },
    { k: 'zoom', label: 'Zoom', def: 0.5, drift: 0.8, fmt: (v) => '×' + (2 ** ((v - 0.5) * 2)).toFixed(2) },
    { k: 'chaos', label: 'Chaos', def: 0.3, drift: 1, tip: 'randomness, and how often the pattern re-rolls' },
    { k: 'trails', label: 'Trails', def: 0.3, drift: 0.6, tip: 'how long old frames linger' },
    { k: 'weight', label: 'Weight', def: 0.2, drift: 0.6, tip: 'line thickness' },
    { k: 'glitch', label: 'Glitch', def: 0.15, drift: 0 },
    { k: 'color', label: 'Color', def: 0.75, drift: 0.4, tip: 'how colourful (0 = black and white)' },
    { k: 'hue', label: 'Hue', def: 0.55, drift: 1, fmt: (v) => `${Math.round(v * 360)}°`, tip: 'base colour; Music mode moves it on its own' },
    { k: 'drift', label: 'Drift', def: 0, drift: 0, tip: 'lets the knobs wander on their own; above 60 % the form changes too' },
  ];
  const defaults = () => {
    const p = { form: 0, cmode: 4, mirror: true, invert: false, seed: 1 };
    KNOBS.forEach((kn) => (p[kn.k] = kn.def));
    return p;
  };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };

  const G = (V.gen = { FORMS, CMODES, KNOBS, speedMul, p: Object.assign(defaults(), store.get('vis.gen') || {}), live: null });
  if (!(G.p.form >= 0 && G.p.form < FORMS.length)) G.p.form = 0;
  G.save = () => store.set('vis.gen', G.p);
  G.reset = () => { G.p = Object.assign(defaults(), { seed: G.p.seed + 1 }); G.save(); };
  G.nextForm = (d = 1) => { G.p.form = V.mod(G.p.form + d, FORMS.length); G.save(); };
  G.mutate = () => {
    const r = Math.random, p = G.p;
    p.form = Math.floor(r() * FORMS.length);
    p.density = 0.2 + r() * 0.7; p.depth = r(); p.sym = r(); p.spin = 0.2 + r() * 0.6; p.speed = 0.3 + r() * 0.4;
    p.zoom = 0.35 + r() * 0.4; p.chaos = r() * 0.8; p.trails = r() * 0.75; p.weight = r() * 0.5;
    p.mirror = r() < 0.6; p.seed++;
    p.hue = r(); p.color = 0.4 + r() * 0.6; p.cmode = r() < 0.1 ? 0 : 1 + Math.floor(r() * 4);
    G.save();
  };
  const noise = (t, i) => 0.5 * Math.sin(t * 0.37 + i * 1.7) + 0.3 * Math.sin(t * 0.23 + i * 4.1 + 1) + 0.2 * Math.sin(t * 0.11 + i * 2.3 + 2);
  G.compute = (b) => {
    const p = G.p, out = { form: p.form };
    KNOBS.forEach((kn, i) => {
      let v = p[kn.k];
      if (p.drift && kn.drift) v += p.drift * kn.drift * 0.45 * noise(b * 0.3, i);
      out[kn.k] = V.clamp(v);
    });
    if (p.drift > 0.6) out.form = (p.form + Math.floor(b / 32)) % FORMS.length;
    return out;
  };

  /* ---------- panel ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const pt = (r, deg) => { const a = (deg * Math.PI) / 180; return `${(22 + r * Math.sin(a)).toFixed(2)} ${(22 - r * Math.cos(a)).toFixed(2)}`; };
  const arc = (v) => (v <= 0.002 ? '' : `M${pt(16, -135)} A16 16 0 ${v * 270 > 180 ? 1 : 0} 1 ${pt(16, -135 + 270 * v)}`);

  function makeKnob(spec, get, set) {
    const el = document.createElement('div');
    el.className = 'knob';
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', spec.label);
    el.setAttribute('aria-valuemin', 0);
    el.setAttribute('aria-valuemax', 100);
    if (spec.tip) el.title = `${spec.label}: ${spec.tip} (drag, scroll or arrow keys; double-click resets)`;
    el.innerHTML = `<svg viewBox="0 0 44 44" aria-hidden="true"><path class="tr" d="M${pt(16, -135)} A16 16 0 1 1 ${pt(16, 135)}"/><path class="va"/>` +
      `<line class="pt" x1="22" y1="22" x2="22" y2="9"/><circle class="lv" r="2.4" cx="22" cy="6"/></svg><span class="kl">${spec.label}</span><span class="kv"></span>`;
    const va = $('.va', el), ptr = $('.pt', el), lv = $('.lv', el), kv = $('.kv', el);
    let shown = -1, shownLive = -1;
    el.render = (live) => {
      const v = get();
      if (v !== shown) {
        shown = v;
        va.setAttribute('d', arc(v));
        ptr.setAttribute('transform', `rotate(${-135 + 270 * v} 22 22)`);
        kv.textContent = (spec.fmt || pct)(v);
        el.setAttribute('aria-valuenow', pct(v));
        el.setAttribute('aria-valuetext', String((spec.fmt || pct)(v)));
      }
      const l = live == null ? v : live;
      if (Math.abs(l - shownLive) > 0.003) {
        shownLive = l;
        const [x, y] = pt(19.5, -135 + 270 * l).split(' ');
        lv.setAttribute('cx', x); lv.setAttribute('cy', y);
        lv.style.opacity = Math.abs(l - v) > 0.01 ? 1 : 0;
      }
    };
    const put = (v) => { set(V.clamp(v)); el.render(); };
    let drag = null;
    el.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, x: e.clientX, v: get() }; el.setPointerCapture(e.pointerId); el.focus(); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (drag) put(drag.v + (drag.y - e.clientY) * 0.005 + (e.clientX - drag.x) * 0.002); });
    el.addEventListener('pointerup', () => (drag = null));
    el.addEventListener('pointercancel', () => (drag = null));
    el.addEventListener('dblclick', () => put(spec.def));
    el.addEventListener('wheel', (e) => { e.preventDefault(); put(get() - Math.sign(e.deltaY) * 0.03); }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const s = e.shiftKey ? 0.1 : 0.02, k = e.key;
      if (k === 'ArrowUp' || k === 'ArrowRight') put(get() + s);
      else if (k === 'ArrowDown' || k === 'ArrowLeft') put(get() - s);
      else if (k === 'Home') put(0);
      else if (k === 'End') put(1);
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    return el;
  }

  const UI = (V.ui = {});
  UI.init = (api) => {
    const panel = document.getElementById('panel'), A = V.audio;
    panel.innerHTML = `
      <div class="ph"><span>Generator</span><button id="gGo" title="Switch to the Generator pack">▶ Show</button><button id="gHide" title="H: hide all controls">Hide all</button><button id="gClose" aria-label="Close knobs (G)" title="G">✕</button></div>
      <div class="forms" role="group" aria-label="Form"></div>
      <div class="knobs" id="gKnobs"></div>
      <div class="row cmodes" role="group" aria-label="Colour mode"><span class="sl">Color</span></div>
      <div class="row"><button id="gMirror">Mirror</button><button id="gInvert">Invert</button><button id="gMutate" title="Random settings (or click the picture)">Mutate</button><button id="gReset">Reset</button></div>
      <div class="row slots"><span class="sl">Memory</span><button data-s="0">1</button><button data-s="1">2</button><button data-s="2">3</button><button data-s="3">4</button><button id="gStore" title="Then press a slot number to save into it">Save…</button></div>
      <div class="ph"><span>Audio</span></div>
      <div class="row"><button id="aSys" title="Share a screen or tab with its sound">Computer sound</button><button id="aMic">Mic</button><button id="aStop">Stop</button></div>
      <div class="meters"><div class="mt"><i id="mB"></i><span>Bass</span></div><div class="mt"><i id="mM"></i><span>Mid</span></div><div class="mt"><i id="mH"></i><span>High</span></div><div class="mt hit"><i id="mX"></i><span>Hit</span></div></div>
      <div class="arow"><div id="aKnob"></div><div class="atxt"><button id="aSync" title="Use the beat found in the music as the clock (MIDI still wins)">Sync tempo</button><div id="aBpm">--</div><div id="aMsg" class="msg"></div></div></div>
      <p class="hint">Computer sound: Chrome asks what to share. Pick <b>Entire screen</b> (or the tab playing the music) and tick <b>Also share system audio</b>. Only the sound levels are read; nothing is recorded or sent.</p>`;

    const forms = $('.forms', panel), formBtns = FORMS.map((f, i) => {
      const b = document.createElement('button');
      b.textContent = f;
      b.onclick = () => { G.p.form = i; G.save(); };
      forms.appendChild(b);
      return b;
    });
    const cmodeTips = ['black and white', 'one colour', 'two opposite colours', 'all colours spread round the kaleidoscope', 'colours follow the music (or drift by themselves)'];
    const cmodeBtns = CMODES.map((m, i) => {
      const b = document.createElement('button');
      b.textContent = m; b.title = cmodeTips[i];
      b.onclick = () => { G.p.cmode = i; G.save(); };
      $('.cmodes', panel).appendChild(b);
      return b;
    });
    const knobs = KNOBS.map((kn) => {
      const el = makeKnob(kn, () => G.p[kn.k], (v) => { G.p[kn.k] = v; G.save(); });
      $('#gKnobs', panel).appendChild(el);
      return [kn.k, el];
    });
    const reactKnob = makeKnob({ label: 'React', def: 0.7, tip: 'how hard the picture reacts to the sound' }, () => A.react, (v) => { A.react = v; A.save(); });
    $('#aKnob', panel).appendChild(reactKnob);

    $('#gMirror').onclick = () => { G.p.mirror = !G.p.mirror; G.save(); };
    $('#gInvert').onclick = () => { G.p.invert = !G.p.invert; G.save(); };
    $('#gMutate').onclick = G.mutate;
    $('#gReset').onclick = G.reset;
    $('#gGo').onclick = () => api.setPack('gen');
    $('#gClose').onclick = () => UI.toggle(false);
    $('#gHide').onclick = () => UI.clean(true);
    let storing = false;
    $('#gStore').onclick = () => (storing = !storing);
    panel.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => {
      const slots = store.get('vis.genSlots') || [], i = +b.dataset.s;
      if (storing) { slots[i] = Object.assign({}, G.p); store.set('vis.genSlots', slots); storing = false; }
      else if (slots[i]) { G.p = Object.assign(defaults(), slots[i]); G.save(); }
    }));
    $('#aSys').onclick = () => A.listen('system');
    $('#aMic').onclick = () => A.listen('mic');
    $('#aStop').onclick = () => A.stop();
    $('#aSync').onclick = () => { A.sync = !A.sync; A.save(); };

    const press = (id, on) => $(id).setAttribute('aria-pressed', !!on);
    UI.tick = () => {
      if (panel.hidden) return;
      const live = G.live || {};
      knobs.forEach(([k, el]) => el.render(live[k]));
      cmodeBtns.forEach((b, i) => b.setAttribute('aria-pressed', i === (G.p.cmode ?? 4)));
      if (G.swatch) knobs.forEach(([k, el]) => { if (k === 'hue' || k === 'color') el.style.setProperty('--sw', G.swatch); });
      reactKnob.render();
      const lf = live.form ?? G.p.form;
      formBtns.forEach((b, i) => { b.setAttribute('aria-pressed', i === G.p.form); b.classList.toggle('live', i === lf && i !== G.p.form); });
      press('#gMirror', G.p.mirror); press('#gInvert', G.p.invert); press('#gStore', storing);
      const slots = store.get('vis.genSlots') || [];
      panel.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('empty', !slots[+b.dataset.s]));
      $('#gGo').hidden = api.getPack() === 'gen';
      press('#aSys', A.kind === 'computer sound'); press('#aMic', A.kind === 'microphone'); press('#aSync', A.sync);
      $('#aStop').disabled = !A.on;
      $('#mB').style.width = `${pct(A.bass)}%`; $('#mM').style.width = `${pct(A.mid)}%`;
      $('#mH').style.width = `${pct(A.high)}%`; $('#mX').style.width = `${pct(A.hit)}%`;
      $('#aBpm').textContent = A.on ? (A.bpm ? `${A.bpm.toFixed(1)} BPM · lock ${pct(A.conf)}%` : 'finding the beat…') : 'not listening';
      $('#aMsg').textContent = A.err || (A.on ? `listening: ${A.kind}${A.clocking() ? ' · driving the clock' : ''}` : '');
    };

    UI.toggle = (show = panel.hidden) => {
      panel.hidden = !show;
      store.set('vis.panel', show);
      if (show) UI.tick();
    };
    UI.clean = (on = !document.body.classList.contains('clean')) => document.body.classList.toggle('clean', on);
    UI.toggle(!!store.get('vis.panel'));
  };
})();
