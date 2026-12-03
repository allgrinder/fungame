// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// Battle sound synthesised with Web Audio: rifle cracks, the M1919's steady thump against the
// MG 42's tearing burst, tank guns, shell impacts, the distant rumble of the front, wind.
'use strict';
const Sound = (() => {
  let ac = null, out = null, noiseBuf = null, ambience = null;
  function attach(a) {
    if (ac || !a) return; ac = a.ac; out = a.out;
    const len = ac.sampleRate * 2; noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = w * 0.6 + b * 3; }
    startAmbience();
  }
  function noise(t, dur, f0, f1, q, vol, pan = 0, type = 'lowpass') {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(f).connect(g).connect(p).connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function thump(t, f0, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.35, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur);
  }
  // distance falloff from the camera's point of interest; far fights become a muffled roll
  const level = d => Math.max(0, Math.min(1, 220 / (d + 60)));
  const muffle = d => Math.max(300, 9000 / (1 + d / 250));
  let budget = 0, lastT = 0;
  function play(kind, d, pan, extra = {}) {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime;
    if (t - lastT > 0.05) { budget = 0; lastT = t; }
    if (++budget > 14) return;                  // never flood the mixer
    const L = level(d), m = muffle(d);
    if (L < 0.015) return;
    switch (kind) {
      case 'rifle': { const n = Math.min(4, extra.n || 3); for (let i = 0; i < n; i++) noise(t + Math.random() * 0.5, 0.12, m, m * 0.3, 0.7, 0.35 * L, pan, 'lowpass'); break; }
      case 'mg_de': for (let i = 0; i < 12; i++) noise(t + i * 0.05, 0.06, m, m * 0.5, 0.8, 0.28 * L, pan); break;   // ~1200 rounds a minute: a tearing burr
      case 'mg_us': for (let i = 0; i < 7; i++) noise(t + i * 0.12, 0.09, m * 0.8, m * 0.3, 0.8, 0.3 * L, pan); break; // ~500 rounds a minute: a steady knock
      case 'cannon': noise(t, 0.9, Math.min(m, 2500), 120, 0.6, 0.9 * L, pan); thump(t, 70, 0.6, 0.7 * L); break;
      case 'at': noise(t, 0.5, 1800, 300, 0.7, 0.5 * L, pan, 'bandpass'); break;
      case 'shell': noise(t, 1.6, Math.min(m, 1500), 60, 0.5, 1.0 * L, pan); thump(t, 55, 1.0, 0.9 * L); break;
      case 'clang': { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = 900 + Math.random() * 300; g.gain.setValueAtTime(0.25 * L, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4); break; }
      case 'whistle': { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(500, t + 1.1); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 * L, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(g).connect(out); o.start(t); o.stop(t + 1.2); break; }
      case 'ui': { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = extra.f || 660; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); o.connect(g).connect(out); o.start(t); o.stop(t + 0.1); break; }
      case 'plane': {   // a radial engine roaring in, overhead, and away: rising then falling pitch
        const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(95, t + 15); o.frequency.linearRampToValueAtTime(58, t + 24);
        f.type = 'lowpass'; f.frequency.value = 700;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 15); g.gain.exponentialRampToValueAtTime(0.0001, t + 25);
        o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 25);
        noise(t + 12, 6, 900, 300, 0.6, 0.25, 0); break;
      }
      case 'mortar': thump(t, 140, 0.25, 0.4 * L); noise(t, 0.3, 1200, 300, 0.7, 0.25 * L, pan); break;
      case 'collapse': noise(t, 2.4, 600, 50, 0.5, 0.9 * L, pan); thump(t + 0.1, 45, 1.5, 0.7 * L); break;
      case 'radio': noise(t, 0.35, 2400, 1800, 4, 0.08, 0, 'bandpass'); noise(t + 0.4, 0.3, 2200, 1600, 4, 0.06, 0, 'bandpass'); break;
    }
  }
  function startAmbience() {
    // wind and the far-off rumble of artillery all along the front
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = ac.createGain(); g.gain.value = 0.05;
    s.connect(f).connect(g).connect(out); s.start();
    ambience = setInterval(() => {   // presentation only: a timer is fine here, it never touches the game state
      if (!ac || ac.state !== 'running') return;
      if (Math.random() < 0.35) { const t = ac.currentTime; noise(t, 2.5, 220, 40, 0.5, 0.12 + Math.random() * 0.1, Math.random() * 2 - 1); }
    }, 1500);
  }
  return { attach, play };
})();
