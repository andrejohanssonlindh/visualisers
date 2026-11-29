/* VIS.synth: the small built-in beat (kick, hats, seeded square arp) for when no MIDI clock is present.
   While it plays, the audio clock is the beat source. */
(function () {
  const VIS = window.VIS, C = VIS.clock;
  let ac = null, master, noiseBuf, t0 = 0, nextStep = 0;
  const S = (VIS.synth = { on: false });
  const BPS = () => C.bpm / 60;

  function init() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor();
    master = ac.createGain();
    master.gain.value = 0.45;
    master.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function kick(t) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
  }
  function hat(t, v) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7500;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 0.5); s.stop(t + 0.06);
  }
  function blip(t, freq, cut) {
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'square'; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 7;
    g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 0.15);
  }
  const SCALE = [0, 3, 5, 7, 10, 12, 15, 19];
  function playStep(s, t) {
    if (s % 4 === 0) kick(t);
    if (s % 4 === 2) hat(t, 0.12); else if (s % 2 === 1) hat(t, 0.035);
    const phrase = Math.floor(s / 64), p = s % 16;
    if (VIS.hash(p, phrase, 3) < 0.55) {
      const semi = SCALE[Math.floor(VIS.hash(p, phrase, 5) * SCALE.length)];
      blip(t, 220 * Math.pow(2, semi / 12), 700 + 2600 * (0.5 + 0.5 * Math.sin(s * 0.04)));
    }
  }

  S.beat = () => (ac.currentTime - t0) * BPS();
  S.schedule = () => {
    if (!S.on || C.paused) return;
    const ahead = ac.currentTime + 0.12;
    for (;;) {
      const t = t0 + nextStep / 4 / BPS();
      if (t > ahead) break;
      if (t >= ac.currentTime - 0.01) playStep(nextStep, t);
      nextStep++;
    }
  };
  S.start = async () => {
    if (C.src !== 'internal') return;
    if (!ac) init();
    await ac.resume();
    t0 = ac.currentTime - C.acc / BPS();
    nextStep = Math.ceil(C.acc * 4);
    C.paused = false;
    S.on = true;
  };
  S.stop = () => {
    if (!S.on) return;
    C.acc = S.beat();
    S.on = false;
    ac.suspend();
  };
  S.toggle = () => (S.on ? S.stop() : S.start());
  S.setPaused = (p) => (p ? ac.suspend() : ac.resume());
})();
