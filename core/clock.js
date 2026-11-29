/* VIS.clock: one beat position from either MIDI clock (24 PPQN) or an internal tempo.
   MIDI wins whenever clock ticks arrived in the last 600 ms. Between ticks the beat is
   interpolated from the smoothed tick interval, so motion stays fluid at any frame rate. */
(function () {
  const VIS = window.VIS;
  const C = (VIS.clock = { bpm: 124, acc: 0, paused: false, src: 'internal', onNote: null });
  const M = (C.midi = {
    ok: false, err: '', names: [], ticks: -1, last: 0, tickMs: 0,
    running: false, stopped: false, lastSeen: -1e9, notes: 0,
  });

  /* Priority: MIDI clock, then the beat heard in the computer's audio (core/audio.js, once locked), then internal. */
  C.source = (now) => (now - M.lastSeen < 600 ? 'midi' : VIS.audio && VIS.audio.clocking() ? 'audio' : 'internal');
  C.bpmNow = () => (C.src === 'midi' && C.midiBpm()) || (C.src === 'audio' && VIS.audio.bpm) || C.bpm;
  C.midiBpm = () => (M.tickMs ? 60000 / (24 * M.tickMs) : 0);
  C.midiBeat = (now) => {
    let b = M.ticks / 24;
    if (M.running && M.tickMs > 0 && M.ticks >= 0) b += VIS.clamp((now - M.last) / M.tickMs) / 24;
    return b;
  };
  C.beat = (now) => {
    if (C.src === 'midi') return C.midiBeat(now);
    if (C.src === 'audio') return VIS.audio.acc;
    if (VIS.synth && VIS.synth.on) return VIS.synth.beat();
    return C.acc;
  };
  C.update = (dt, now) => {
    if (VIS.audio) VIS.audio.update(dt, now);
    const s = C.source(now);
    if (s !== C.src) {
      const was = C.beat(now);                              // keep the beat position across the hand-over
      if (s !== 'internal' && VIS.synth && VIS.synth.on) VIS.synth.stop(); // external clock takes over
      if (s === 'internal') C.acc = was;
      else if (s === 'audio') VIS.audio.align(was);
      C.src = s;
    }
    if (C.src !== 'internal') return;
    if (VIS.synth && VIS.synth.on) VIS.synth.schedule();
    else if (!C.paused) C.acc += (dt * C.bpm) / 60;
  };
  C.togglePause = () => {
    if (C.src !== 'internal') return; // transport belongs to the device / the music
    C.paused = !C.paused;
    if (VIS.synth && VIS.synth.on) VIS.synth.setPaused(C.paused);
  };

  function onMsg(ev) {
    const d = ev.data;
    if (!d || !d.length) return;
    const s = d[0], t = ev.timeStamp || performance.now();
    if (s === 0xf8) {
      if (M.last) {
        const iv = t - M.last;
        if (iv > 3 && iv < 150) M.tickMs = M.tickMs ? M.tickMs * 0.92 + iv * 0.08 : iv;
      }
      M.last = t; M.lastSeen = t;
      if (!M.stopped) { M.running = true; M.ticks++; }
    } else if (s === 0xfa) { M.ticks = -1; M.running = true; M.stopped = false; M.last = t; M.lastSeen = t; }
    else if (s === 0xfb) { M.running = true; M.stopped = false; }
    else if (s === 0xfc) { M.running = false; M.stopped = true; }
    else if (s === 0xf2 && d.length > 2) { M.ticks = ((d[2] << 7) | d[1]) * 6 - 1; }
    else if ((s & 0xf0) === 0x90 && d[2] > 0) { M.notes++; if (C.onNote) C.onNote(s & 15, d[1], d[2]); }
  }

  C.connect = async () => {
    if (!navigator.requestMIDIAccess) { M.err = 'this browser has no Web MIDI'; return; }
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      const bind = () => {
        M.names = [];
        access.inputs.forEach((inp) => {
          inp.onmidimessage = onMsg;
          M.names.push(inp.name);
          if (inp.open) inp.open().catch(() => { M.err = `${inp.name} is busy (another app has it open?)`; });
        });
      };
      bind();
      access.onstatechange = bind;
      M.ok = true; M.err = '';
    } catch (e) {
      M.err = `MIDI refused (${e.name || e})`;
    }
  };

  C.status = (now) => {
    if (C.src === 'midi') {
      return `MIDI ${C.midiBpm().toFixed(1)} BPM · ${M.running ? 'PLAY' : 'STOP'} · beat ${Math.floor(C.midiBeat(now))}` +
        (M.notes ? ` · notes ${M.notes}` : '') + (VIS.state.noteArrivals ? ' · notes drive arrivals' : '');
    }
    const au = VIS.audio ? VIS.audio.status() : '';
    if (C.src === 'audio') return `AUDIO ${au}`;
    const midi = M.err ? `MIDI: ${M.err}` : !M.ok ? 'MIDI: waiting for permission'
      : M.names.length ? `MIDI: ${M.names.join(', ')} · no clock yet` : 'MIDI: no inputs';
    return `INT ${C.bpm} BPM${C.paused ? ' · PAUSED' : ''} · ${au ? au + ' · ' : ''}${midi}`;
  };
})();
