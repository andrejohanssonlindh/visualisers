/* VIS.audio: listen to the computer's own sound (a screen or tab share with audio) or a microphone and turn
   it into band levels (bass / mid / high), onset hits and a beat clock.
   Beat tracking: a 100 Hz spectral-flux envelope over the last 8 s is autocorrelated for tempo (with a mild
   prior around 120 BPM against octave errors), then comb-filtered for phase. A free-running beat counter
   (A.acc) is steered toward that phase a little at a time and never steps backwards.
   Nothing is recorded, stored or sent anywhere: the analyser only reads levels. */
(function () {
  const VIS = window.VIS;
  const HZ = 100, LEN = 800, LAT = 0.02; // envelope rate, 8 s buffer, capture latency to add back (s)
  const A = (VIS.audio = {
    on: false, kind: '', err: '', sync: true, react: 0.7,
    lvl: 0, bass: 0, mid: 0, high: 0, hit: 0, hits: 0,
    bpm: 0, conf: 0, locked: false, acc: 0,
  });
  try {
    A.react = VIS.clamp(+(localStorage.getItem('vis.react') ?? 0.7));
    A.sync = localStorage.getItem('vis.audioSync') !== '0';
  } catch {}
  A.save = () => { try { localStorage.setItem('vis.react', A.react); localStorage.setItem('vis.audioSync', A.sync ? '1' : '0'); } catch {} };

  let ac = null, an = null, srcNode = null, stream = null, spec = null, prev = null, binHz = 23.4;
  const env = new Float32Array(LEN);
  const fluxHist = new Float32Array(90);
  let envN, envT, fh, lastEst, lastHitT, pending, cand, candN, phaseN, trk, specCache, specFrame, frameNo = 0;
  function resetState() {
    env.fill(0); fluxHist.fill(0);
    envN = 0; envT = 0; fh = 0; lastEst = 0; lastHitT = 0; pending = 0; cand = 0; candN = 0; phaseN = 0;
    trk = {}; specCache = null; specFrame = -1;
    Object.assign(A, { lvl: 0, bass: 0, mid: 0, high: 0, hit: 0, bpm: 0, conf: 0, locked: false });
  }
  resetState();

  const ago = (k) => env[VIS.mod(envN - 1 - k, LEN)]; // envelope sample k bins ago
  function avg(lo, hi) {
    const a = Math.max(1, Math.round(lo / binHz)), b = Math.min(spec.length - 1, Math.round(hi / binHz));
    let s = 0;
    for (let i = a; i <= b; i++) s += spec[i];
    return s / ((b - a + 1) * 255);
  }
  /* Auto-gain per band: a slow-rising floor and a slow-falling ceiling, so quiet and loud songs both use
     the full 0..1 range. Fast attack, ~0.1 s release on the output. */
  function band(key, raw, dt) {
    const t = trk[key] || (trk[key] = { lo: raw, hi: raw + 0.05, v: 0 });
    t.lo = raw < t.lo ? raw : t.lo + (raw - t.lo) * (1 - Math.exp(-dt * 0.4));
    t.hi = raw > t.hi ? raw : t.hi + (raw - t.hi) * (1 - Math.exp(-dt * 0.15));
    const v = VIS.clamp((raw - t.lo) / Math.max(0.06, t.hi - t.lo));
    t.v = v > t.v ? v : t.v * Math.exp(-dt * 10);
    return t.v;
  }

  function pushEnv(now, v) {
    if (!envT) envT = now;
    let n = Math.floor(((now - envT) * HZ) / 1000);
    if (n <= 0) { if (envN) { const i = VIS.mod(envN - 1, LEN); env[i] = Math.max(env[i], v); } return; }
    if (n > LEN) { n = LEN; envT = now; } else envT += (n * 1000) / HZ;
    for (let i = 0; i < n - 1; i++) env[envN++ % LEN] = 0;
    env[envN++ % LEN] = v;
  }

  function estimate() {
    const N = Math.min(envN, LEN);
    if (N < 300) return;
    const x = new Float32Array(N);
    let mean = 0;
    for (let i = 0; i < N; i++) { x[i] = ago(N - 1 - i); mean += x[i]; }
    mean /= N;
    let r0 = 0;
    for (let i = 0; i < N; i++) { x[i] -= mean; r0 += x[i] * x[i]; }
    r0 /= N;
    if (r0 < 1e-10 || !(A.raw > 0.03)) return; // silence: keep the last tempo and coast
    const minL = 31, maxL = 100, top = Math.min(2 * maxL + 2, N - 50), r = new Float32Array(2 * maxL + 3);
    for (let L = minL - 1; L <= top; L++) {
      let s = 0;
      for (let i = L; i < N; i++) s += x[i] * x[i - L];
      r[L] = s / (N - L);
    }
    const score = (L) => {
      const bpm = (60 * HZ) / L, oct = Math.log2(bpm / 120) / 0.85;
      return (r[L] + 0.5 * (r[2 * L] || 0)) * Math.exp(-0.5 * oct * oct);
    };
    let best = minL, bs = -Infinity;
    for (let L = minL; L <= maxL; L++) { const s = score(L); if (s > bs) { bs = s; best = L; } }
    const s0 = score(best - 1), s2 = score(best + 1), den = s0 - 2 * bs + s2;
    const Lf = best + (den < 0 ? VIS.clamp((0.5 * (s0 - s2)) / den, -0.5, 0.5) : 0);
    const conf = VIS.clamp(r[best] / r0);
    A.conf = A.conf * 0.7 + conf * 0.3;
    if (conf < 0.06) return;
    const bpmNew = (60 * HZ) / Lf;
    if (!A.bpm) A.bpm = bpmNew;
    else if (Math.abs(bpmNew / A.bpm - 1) < 0.04) { A.bpm += (bpmNew - A.bpm) * 0.25; candN = 0; }
    else {
      if (cand && Math.abs(bpmNew / cand - 1) < 0.04) candN++; else { cand = bpmNew; candN = 1; }
      if (candN >= 4) { A.bpm = cand; candN = 0; }
    }

    // phase: which offset (bins since the last beat) lines up best with the onsets of the last ~5 s
    const P = (60 * HZ) / A.bpm, K = Math.max(2, Math.floor(Math.min(N, 500) / P) - 1), S = [];
    let bPhi = 0, bS = -Infinity;
    for (let phi = 0; phi < Math.ceil(P); phi++) {
      let s = 0, w = 1;
      for (let k = 0; k < K; k++) {
        const i = Math.round(phi + k * P);
        if (i + 1 >= N) break;
        s += w * (ago(i) + 0.5 * (ago(i + 1) + (i > 0 ? ago(i - 1) : 0)));
        w *= 0.85;
      }
      S.push(s);
      if (s > bS) { bS = s; bPhi = phi; }
    }
    const m = S.length, a0 = S[VIS.mod(bPhi - 1, m)], a2 = S[(bPhi + 1) % m], d2 = a0 - 2 * bS + a2;
    const phi = bPhi + (d2 < 0 ? VIS.clamp((0.5 * (a0 - a2)) / d2, -0.5, 0.5) : 0);
    const target = VIS.mod(((phi / HZ + LAT) * A.bpm) / 60, 1);
    const err = VIS.mod(target - VIS.mod(A.acc, 1) + 0.5, 1) - 0.5;
    if (!A.locked) {
      A.acc = Math.floor(A.acc) + target;
      if (++phaseN >= 3 && A.conf > 0.12) A.locked = true;
    } else pending = err * 0.5;
  }

  A.update = (dt, now) => {
    frameNo++;
    if (!A.on || !an) return;
    an.getByteFrequencyData(spec);
    A.raw = avg(40, 8000);
    A.lvl = band('lvl', A.raw, dt);
    A.bass = band('bass', avg(35, 150), dt);
    A.mid = band('mid', avg(150, 2000), dt);
    A.high = band('high', avg(2000, 11000), dt);
    if (A.raw < 0.03) A.lvl = A.bass = A.mid = A.high = 0;

    /* Spectral flux, mostly from the low end: kicks carry the beat in most music, and on a dB scale a
       broadband hi-hat would otherwise outvote them and put the beat on the off-beat. */
    let lo = 0, nl = 0, all = 0, na = 0;
    const topBin = Math.min(spec.length, Math.round(8000 / binHz)), loTop = 200 / binHz;
    for (let i = 1; i < topBin; i++) {
      const m = spec[i] / 255, d = Math.max(0, m - prev[i]);
      prev[i] = m;
      if (i < loTop) { lo += d; nl++; }
      all += d; na++;
    }
    const fl = 0.7 * (lo / Math.max(1, nl)) + 0.3 * (all / na);
    pushEnv(now, fl);

    // onset hit: flux well above its recent spread
    let mu = 0, sd = 0;
    for (const v of fluxHist) mu += v;
    mu /= fluxHist.length;
    for (const v of fluxHist) sd += (v - mu) * (v - mu);
    sd = Math.sqrt(sd / fluxHist.length);
    fluxHist[fh++ % fluxHist.length] = fl;
    A.hit *= Math.exp(-dt * 6);
    if (fl > mu + 1.5 * sd && fl > 0.006 && now - lastHitT > 120) { A.hit = 1; A.hits++; lastHitT = now; }

    if (now - lastEst > 250) { lastEst = now; estimate(); }
    if (A.bpm) {
      const adv = (dt * A.bpm) / 60, d = VIS.clamp(pending, -0.5 * adv, 0.8 * adv);
      A.acc += adv + d;
      pending -= d;
    }
  };

  /* n log-spaced bands from 50 Hz to 11 kHz, 0..1, cached per frame. */
  A.spectrum = (n) => {
    if (!A.on || !spec) return null;
    if (specCache && specCache.length === n && specFrame === frameNo) return specCache;
    const out = new Float32Array(n), lo = Math.log(50), hi = Math.log(11000);
    for (let i = 0; i < n; i++) {
      const f0 = Math.exp(lo + ((hi - lo) * i) / n), f1 = Math.exp(lo + ((hi - lo) * (i + 1)) / n);
      out[i] = VIS.clamp((avg(f0, Math.max(f1, f0 + binHz)) - 0.22) / 0.6);
    }
    specCache = out; specFrame = frameNo;
    return out;
  };

  /* Keep the beat count continuous when audio takes over from another clock: same integer beat region,
     the audio's own phase, never earlier than where the old clock was. */
  A.align = (b) => { A.acc = b + VIS.mod(VIS.mod(A.acc, 1) - VIS.mod(b, 1), 1); };
  A.clocking = () => A.on && A.sync && A.locked && A.bpm > 0;

  function attach(node, kind) {
    const ctx = node.context;
    an = ctx.createAnalyser();
    an.fftSize = 2048; an.smoothingTimeConstant = 0; an.minDecibels = -90; an.maxDecibels = -20;
    node.connect(an);
    srcNode = node;
    spec = new Uint8Array(an.frequencyBinCount);
    prev = new Float32Array(spec.length);
    binHz = ctx.sampleRate / an.fftSize;
    resetState();
    A.on = true; A.kind = kind; A.err = '';
  }
  A.attach = attach; // any AudioNode works, e.g. for testing: VIS.audio.attach(osc, 'test')

  const AUD = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  A.listen = async (kind) => {
    A.stop();
    A.err = '';
    if (!navigator.mediaDevices) { A.err = 'needs http://localhost or https'; return; }
    try {
      let s;
      if (kind === 'system') {
        s = await navigator.mediaDevices.getDisplayMedia({
          video: true, audio: AUD, systemAudio: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include', preferCurrentTab: false,
        });
        if (!s.getAudioTracks().length) {
          s.getTracks().forEach((t) => t.stop());
          A.err = 'no sound was shared: tick "Also share system audio" (or "tab audio")';
          return;
        }
        s.getVideoTracks().forEach((t) => t.stop()); // only the sound is used
      } else {
        s = await navigator.mediaDevices.getUserMedia({ audio: AUD });
      }
      stream = s;
      s.getAudioTracks()[0].addEventListener('ended', () => { if (stream === s) A.stop(); });
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      await ac.resume();
      attach(ac.createMediaStreamSource(s), kind === 'system' ? 'computer sound' : 'microphone');
    } catch (e) {
      A.err = e && e.name === 'NotAllowedError' ? 'sharing was cancelled or blocked' : `could not listen (${(e && e.name) || e})`;
    }
  };
  A.stop = () => {
    if (srcNode && an) try { srcNode.disconnect(an); } catch {}
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null; srcNode = null; an = null;
    A.on = false; A.kind = '';
    resetState();
  };

  A.status = () => {
    if (!A.on) return A.err ? `audio: ${A.err}` : '';
    if (!A.bpm) return `listening to ${A.kind} · finding the beat…`;
    return `${A.kind} · ${A.bpm.toFixed(1)} BPM · lock ${Math.round(A.conf * 100)}%${A.locked ? '' : ' (settling)'}`;
  };
})();
