/* VIS engine: canvas, scene registry, step dispatch, glitch, HUD.
   A scene is { pack, name, warm?, init?(F), step?(s,F), note?(ch,n,v,F), draw(ctx,F) }.
   F = { b (beats), step (16th index), sub (0..1 inside the 16th), lb (beat inside scene),
         e (beat envelope 1→0), dt, now, W, H, U (1/1000 of the short side), running } */
(function () {
  const VIS = (window.VIS = window.VIS || {});
  VIS.PRIO = 0.055;   // share of items that stand out
  VIS.LEN = 16;       // beats per scene
  VIS.scenes = [];
  VIS.register = (s) => (VIS.scenes.push(s), s);

  VIS.hash = function (a, b, c) {
    let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x632be5ab, 0x85ebca77) ^ Math.imul((c | 0) + 0x1b873593, 0xc2b2ae3d);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  VIS.mod = (a, n) => ((a % n) + n) % n;
  VIS.clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  VIS.easeOut = (t) => 1 - Math.pow(1 - t, 4);
  VIS.EGA = [[85, 255, 255], [255, 85, 255], [255, 255, 85], [85, 255, 85], [255, 85, 85], [85, 85, 255]];

  const st = (VIS.state = {
    W: 0, H: 0, U: 1, Q: false, color: [242, 242, 242], noteArrivals: false, beat: 1, // beat FX: 0 off, 1 on, 2 strong
    reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  VIS.ink = (a) => `rgba(${st.color[0]},${st.color[1]},${st.color[2]},${a})`;
  VIS.fade = (ctx, a) => { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, st.W, st.H); };
  VIS.font = (px) => `${Math.max(12, Math.round(px * st.U))}px VT323, ui-monospace, Consolas, monospace`;
  VIS.approach = (o, dt, rate = 10) => {
    const k = 1 - Math.exp(-dt * rate);
    o.x += (o.tx - o.x) * k;
    o.y += (o.ty - o.y) * k;
  };

  const store = {
    get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  VIS.start = function () {
    const $ = (id) => document.getElementById(id);
    const cv = $('c'), ctx = cv.getContext('2d'), C = VIS.clock;
    // only packs whose scene files are loaded by index.html
    const PACKS = ['queues', 'aleph', 'triage', 'gen', 'all'].filter((p) => p === 'all' || VIS.scenes.some((s) => s.pack === p));
    let pack = store.get('vis.pack', 'queues');
    st.beat = +store.get('vis.beat', 1) % 3;
    if (!PACKS.includes(pack)) pack = 'queues';
    let idx = 0, active = null, lastStep = 0, last = performance.now(), prevB = -1, hudT = 0, uiT = 0;
    const F = {};
    /* Scene length is set in seconds, not beats: at the start of each scene the current BPM turns
       st.secs into a whole number of bars, so changes still land on a downbeat. F.lb is then stretched
       so every scene still sees 0 → VIS.LEN (16) over its run, whatever the tempo. */
    const SECS = [10, 20, 40, 5];
    st.secs = +store.get('vis.secs', 10);
    if (!SECS.includes(st.secs)) st.secs = 10;
    let sStart = null, sLen = 16;
    const bpmNow = () => C.bpmNow();
    const AU = VIS.audio;
    const plan = (b) => {
      sStart = b;
      sLen = Math.max(4, 4 * Math.round((b + (st.secs * bpmNow()) / 60) / 4) - b);
    };

    function resize() {
      const cw = innerWidth, ch = innerHeight;
      if (st.Q) { st.W = 640; st.H = Math.round((640 * ch) / cw); }
      else { const d = Math.min(devicePixelRatio || 1, 2); st.W = Math.round(cw * d); st.H = Math.round(ch * d); }
      cv.width = st.W; cv.height = st.H; st.U = Math.min(st.W, st.H) / 1000;
      cv.classList.toggle('q', st.Q);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, st.W, st.H);
      active = null; // re-init the scene so layouts pick up the new size
    }
    addEventListener('resize', resize);
    resize();
    // the knob panel stops above the button bar, however many rows the bar wraps to
    const hudSize = () => document.documentElement.style.setProperty('--hudh', `${$('hud').querySelector('.ctl').offsetHeight + 24}px`);
    addEventListener('resize', hudSize);
    hudSize();

    const list = () => (pack === 'all' ? VIS.scenes : VIS.scenes.filter((s) => s.pack === pack));

    function glitch(amt) {
      for (let i = 0; i < 7; i++) {
        const y = Math.random() * st.H, h = Math.random() * st.H * 0.07, dx = (Math.random() - 0.5) * st.W * 0.25 * amt;
        ctx.drawImage(cv, 0, y, st.W, h, dx, y, st.W, h);
      }
    }

    C.onNote = (ch, n, v) => { if (active && active.note) active.note(ch, n, v, F); };

    /* Beat FX drawn over every scene: a kick zoom (applied before the scene draws), an edge frame that
       flashes on each beat, a 16-step row showing the current 16th, and an invert strobe on each bar's
       downbeat (on every beat at level 2). */
    const kick = (F) => 1 + (st.beat ? 0.012 + 0.014 * (st.beat - 1) : 0) * Math.exp(-(F.b % 1) * 7) +
      (st.beat && AU.on ? AU.react * AU.bass * 0.02 : 0);
    function beatFx(F) {
      if (!st.beat || st.reduce || !F.running) return;
      const { W, H, U } = F, bb = F.b % 1, e1 = Math.exp(-bb * 7), lvl = st.beat;
      const bar = Math.floor(F.b) % 4 === 0;
      const t = Math.max(1, U * (bar ? 10 : 5) * lvl * e1);
      ctx.fillStyle = VIS.ink(0.95 * e1);
      ctx.fillRect(0, 0, W, t); ctx.fillRect(0, H - t, W, t); ctx.fillRect(0, 0, t, H); ctx.fillRect(W - t, 0, t, H);
      // 16-step row, top right
      const sz = Math.max(4, 11 * U), gap = Math.max(2, 5 * U), x0 = W - 16 * (sz + gap) - 24 * U, y0 = 22 * U, cur = VIS.mod(F.step, 16);
      ctx.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const x = x0 + i * (sz + gap) + (i >= 8 ? gap : 0), big = i % 4 === 0, s = big ? sz : sz * 0.7, o = (sz - s) / 2;
        if (i === cur) { ctx.fillStyle = VIS.ink(1); ctx.fillRect(x - 1, y0 - 1 - sz * 0.3 * e1, sz + 2, sz + 2 + sz * 0.3 * e1); }
        else { ctx.strokeStyle = VIS.ink(big ? 0.55 : 0.3); ctx.strokeRect(x + o, y0 + o, s, s); }
      }
      // invert strobe
      const sAmt = Math.exp(-bb * 18) * (bar ? (lvl === 2 ? 1 : 0.75) : lvl === 2 ? 0.55 : 0);
      if (sAmt > 0.03) {
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = `rgba(255,255,255,${sAmt})`; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      C.update(dt, now);
      const b = Math.max(0, C.beat(now));
      const L = list();
      if (sStart === null || b < sStart - 0.01) plan(b);                  // first frame, or transport restarted
      else if (b >= sStart + sLen) {
        idx++;
        if (b - (sStart + sLen) > 4) plan(b); else plan(sStart + sLen); // keep the bar grid when on time
      }
      idx = VIS.mod(idx, L.length);
      const scene = L[idx];
      st.color = st.Q ? VIS.EGA[VIS.scenes.indexOf(scene) % VIS.EGA.length] : [242, 242, 242];
      const step = Math.floor(b * 4);
      Object.assign(F, { b, step, sub: b * 4 - step, lb: VIS.clamp(((b - sStart) / sLen) * VIS.LEN, 0, VIS.LEN - 1e-6), len: sLen, dt, now, W: st.W, H: st.H, U: st.U, running: b !== prevB });
      F.e = Math.exp(-(b % 1) * 5) * (st.reduce ? 0.3 : 1);
      F.a = AU; // audio levels for scenes: lvl, bass, mid, high, hit (all 0..1), on
      if (AU.on) F.e = Math.max(F.e * (C.src === 'internal' ? 0.4 : 1), AU.hit * AU.react * (st.reduce ? 0.3 : 1));
      cv.classList.toggle('inv', !!(scene.inverted && scene.inverted()));
      // Colour (core/colour.js): the Aleph pack takes the Generator's Color/Hue/mode; Mono leaves it as it was.
      const coloured = scene.pack === 'aleph' && (VIS.gen.p.cmode ?? 4) !== 0;
      if (coloured) VIS.colour.apply(F, VIS.gen.compute(b), VIS.clamp(b - prevB, 0, 1), 1, AU.on ? AU.react : 0);
      else if (scene.pack !== 'gen') VIS.colour.off();
      VIS.colour.tri = scene.pack === 'triage' && (VIS.gen.p.cmode ?? 4) !== 0; // triage colours by priority class
      VIS.colour.triBase = st.color;

      if (scene !== active) {
        active = scene;
        if (scene.init) scene.init(F);
        if (scene.step) for (let s = step - (scene.warm || 0); s <= step; s++) scene.step(s, F);
        lastStep = step;
        $('scene').textContent = `${String(idx + 1).padStart(2, '0')} / ${scene.name}`;
      } else if (step !== lastStep && scene.step) {
        if (step < lastStep || step - lastStep > 64) lastStep = step - 1;
        for (let s = lastStep + 1; s <= step; s++) scene.step(s, F);
        lastStep = step;
      }

      ctx.save();
      const kz = st.reduce ? 1 : kick(F);
      if (kz !== 1) { ctx.translate(st.W / 2, st.H / 2); ctx.scale(kz, kz); ctx.translate(-st.W / 2, -st.H / 2); }
      scene.draw(ctx, F);
      ctx.restore();
      if (coloured) VIS.untint();
      VIS.unprio();
      beatFx(F);

      if (F.running && !st.reduce) {
        const rem = sStart + sLen - b; // real beats left in this scene
        const g = scene.glitch ? scene.glitch(F) : 0;
        if (g) glitch(g);
        if (L.length === 1) { /* a single held scene: no change-over glitch */ }
        else if (rem < 0.5) glitch((0.5 - rem) * 2);
        else if (Math.floor(b) % 8 === 7 && b % 1 > 0.5 && Math.random() < 0.3) glitch(0.15);
      }
      prevB = b;
      if (now - hudT > 250) { hudT = now; $('meta').textContent = C.status(now); syncButtons(); }
      if (now - uiT > 33) { uiT = now; VIS.ui.tick(); }
      requestAnimationFrame(frame);
    }

    /* controls */
    const hud = $('hud');
    let idleT;
    const wake = () => { if (document.body.classList.contains('clean')) return; hud.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => hud.classList.add('idle'), 3000); };
    ['pointermove', 'pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, wake));
    wake();

    const curB = () => Math.max(0, C.beat(performance.now()));
    const next = (d = 1) => { idx += d; plan(curB()); active = null; ctx.fillStyle = VIS.ink(0.5); ctx.fillRect(0, 0, st.W, st.H); };
    const setPack = (p) => { pack = p; store.set('vis.pack', pack); idx = 0; plan(curB()); active = null; };
    const cyclePack = () => setPack(PACKS[(PACKS.indexOf(pack) + 1) % PACKS.length]);
    const cycleLen = () => { st.secs = SECS[(SECS.indexOf(st.secs) + 1) % SECS.length]; store.set('vis.secs', st.secs); plan(curB()); };
    const toggleQ = () => { st.Q = !st.Q; resize(); };
    const toggleNotes = () => { st.noteArrivals = !st.noteArrivals; };
    const cycleBeat = () => { st.beat = (st.beat + 1) % 3; store.set('vis.beat', st.beat); };
    const full = () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    function syncButtons() {
      $('bPack').textContent = `Pack: ${pack}`;
      $('bBeat').textContent = `Beat: ${['off', 'on', 'strong'][st.beat]}`;
      $('bLen').textContent = `Len: ${st.secs}s`;
      $('bQ').setAttribute('aria-pressed', st.Q);
      $('bNotes').setAttribute('aria-pressed', st.noteArrivals);
      $('bSound').setAttribute('aria-pressed', !!(VIS.synth && VIS.synth.on));
      $('bSound').disabled = C.src !== 'internal';
      $('bMidi').setAttribute('aria-pressed', C.src === 'midi');
      $('bKnobs').setAttribute('aria-pressed', !$('panel').hidden);
      $('bListen').setAttribute('aria-pressed', AU.on);
    }

    VIS.ui.init({ setPack, getPack: () => pack });
    const listen = () => (AU.on ? AU.stop() : AU.listen('system'));
    cv.addEventListener('click', () => (pack === 'gen' && active && active.click ? active.click() : next(1)));
    $('bKnobs').onclick = () => VIS.ui.toggle();
    let peekT;
    addEventListener('pointerdown', (ev) => {
      if (!document.body.classList.contains('clean') || ev.target.id === 'bShow') return;
      document.body.classList.add('peek'); clearTimeout(peekT);
      peekT = setTimeout(() => document.body.classList.remove('peek'), 2500);
    });
    $('bShow').onclick = () => { document.body.classList.remove('peek'); VIS.ui.clean(false); wake(); };
    $('bListen').onclick = listen;
    $('bNext').onclick = () => next(1);
    $('bPack').onclick = cyclePack;
    $('bBeat').onclick = cycleBeat;
    $('bLen').onclick = cycleLen;
    $('bQ').onclick = toggleQ;
    $('bNotes').onclick = toggleNotes;
    $('bSound').onclick = () => VIS.synth.toggle();
    $('bMidi').onclick = () => C.connect();
    $('bFull').onclick = full;
    addEventListener('keydown', (ev) => {
      if (ev.target.tagName === 'BUTTON' && (ev.key === ' ' || ev.key === 'Enter')) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = ev.key.toLowerCase();
      if (k === 'h' || (k === 'escape' && document.body.classList.contains('clean'))) { VIS.ui.clean(); if (!document.body.classList.contains('clean')) wake(); else hud.classList.add('idle'); }
      else if (k === 'g') VIS.ui.toggle();
      else if (k === 'a') listen();
      else if (k === 'x') VIS.gen.mutate();
      else if (k === '.' || k === ',') VIS.gen.nextForm(k === '.' ? 1 : -1);
      else if (k === ' ') { ev.preventDefault(); C.togglePause(); }
      else if (k === 'n' || k === 'arrowright') next(1);
      else if (k === 'p' || k === 'arrowleft') next(-1);
      else if (k === 's') VIS.synth.toggle();
      else if (k === 'q') toggleQ();
      else if (k === 'f') full();
      else if (k === 'm') toggleNotes();
      else if (k === 'k') cyclePack();
      else if (k === 'b') cycleBeat();
      else if (k === 'l') cycleLen();
    });

    C.connect();
    syncButtons();
    // When served by serve.js, report clock state so it can be read from the server log.
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      setInterval(() => {
        const M = C.midi;
        const s = `${C.status(performance.now())} | inputs: ${M.names.join(', ') || 'none'} | err: ${M.err || '-'} | tickMs ${M.tickMs.toFixed(2)} | ua ${navigator.userAgent.includes('Electron') ? 'electron' : 'browser'}`;
        fetch('/status', { method: 'POST', body: s.replace(/beat \d+/, 'beat N') }).catch(() => {});
      }, 2000);
    }
    requestAnimationFrame(frame);
  };
})();
