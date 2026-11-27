/* IRON FRONT: WW2 — Web Audio synthesis. No audio files are needed: every sound is built from
 * filtered noise bursts and oscillators. Audio only starts after the first user gesture and every
 * call is wrapped so a missing/blocked AudioContext can never crash the game. */
(function (IF) {
  'use strict';
  const U = IF.U;
  let ctx = null, master = null, musicG = null, sfxG = null, ambG = null, noiseBuf = null, ok = false;
  let voices = 0, ambOn = false, musicOn = false, musicTimer = 0, nextBeat = 0, beat = 0, musicMode = 'menu', distTimer = 0;
  const lastPlay = {};
  const A = { listener: { x: 0, y: 0 }, tension: 0 };

  /** Create/resume the context. Must be called from a user gesture handler. */
  A.unlock = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      musicG = ctx.createGain(); musicG.connect(master);
      sfxG = ctx.createGain(); sfxG.connect(master);
      ambG = ctx.createGain(); ambG.connect(master);
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      ok = true;
      A.applyVolumes();
      if (A._wantMusic) A.startMusic(A._wantMusic);
      if (A._wantAmb) A.startAmbient();
    } catch (e) { ok = false; ctx = null; }
  };

  A.applyVolumes = function () {
    if (!ok) return;
    const s = IF.Save.data.settings;
    master.gain.value = s.master; musicG.gain.value = s.music * 0.7; sfxG.gain.value = s.sfx; ambG.gain.value = s.sfx * 0.8;
  };

  // ---- synthesis helpers -------------------------------------------------
  function noise(t, dur, o, dest) {
    o = o || {};
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f || 1500, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + dur);
    f.Q.value = o.q || 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.5, t + (o.att || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function tone(t, freq, dur, o, dest) {
    o = o || {};
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.3, t + (o.att || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dest); osc.start(t); osc.stop(t + dur + 0.05);
  }
  const clack = (t, d, f, v) => { noise(t, 0.05, { f: f || 2600, q: 2, vol: v || 0.35 }, d); tone(t, (f || 2600) / 3, 0.04, { type: 'triangle', vol: (v || 0.35) * 0.5 }, d); };

  // ---- sound recipes: (time, destination, options) ------------------------
  const R = {
    garand(t, d, o) {
      const p = o.pf || 1;
      noise(t, 0.14, { f: 1800 * p, f2: 700, vol: 0.9 }, d); noise(t, 0.28, { type: 'lowpass', f: 600, vol: 0.8 }, d);
      tone(t, 130, 0.14, { type: 'sawtooth', f2: 45, vol: 0.5 }, d);
      if (o.last) tone(t + 0.07, 2900, 0.35, { type: 'sine', vol: 0.18 }, d);
    },
    rifle(t, d, o) { R.garand(t, d, o); },
    thompson(t, d, o) { const p = o.pf || 1; noise(t, 0.09, { f: 2300 * p, f2: 900, vol: 0.7 }, d); tone(t, 190, 0.07, { type: 'square', f2: 70, vol: 0.28 }, d); },
    bar(t, d, o) { noise(t, 0.12, { f: 1400, f2: 500, vol: 0.85 }, d); noise(t, 0.2, { type: 'lowpass', f: 500, vol: 0.6 }, d); tone(t, 105, 0.13, { type: 'sawtooth', f2: 40, vol: 0.45 }, d); },
    pistol(t, d, o) { const p = o.pf || 1; noise(t, 0.08, { f: 2900 * p, f2: 1200, vol: 0.7 }, d); tone(t, 230, 0.06, { type: 'square', f2: 90, vol: 0.25 }, d); },
    sniper(t, d) {
      noise(t, 0.25, { f: 1100, f2: 400, vol: 1 }, d); noise(t, 0.5, { type: 'lowpass', f: 420, vol: 0.9 }, d);
      tone(t, 85, 0.3, { type: 'sawtooth', f2: 28, vol: 0.55 }, d); noise(t + 0.16, 0.7, { type: 'lowpass', f: 380, vol: 0.25 }, d);
    },
    grease(t, d) { noise(t, 0.1, { f: 1600, f2: 600, vol: 0.7 }, d); tone(t, 115, 0.08, { type: 'square', f2: 55, vol: 0.3 }, d); },
    mg(t, d) { noise(t, 0.1, { f: 1300, f2: 450, vol: 0.85 }, d); tone(t, 95, 0.1, { type: 'sawtooth', f2: 40, vol: 0.45 }, d); },
    shotgun(t, d) { noise(t, 0.22, { f: 900, f2: 300, vol: 1 }, d); tone(t, 70, 0.2, { type: 'sawtooth', f2: 28, vol: 0.55 }, d); },
    suppressed(t, d) { noise(t, 0.05, { f: 3200, vol: 0.16 }, d); tone(t, 520, 0.03, { type: 'square', vol: 0.05 }, d); },
    dry(t, d) { clack(t, d, 3200, 0.25); },
    reload(t, d) { clack(t, d, 2200, 0.35); clack(t + 0.32, d, 1500, 0.4); clack(t + 0.62, d, 2800, 0.3); },
    bolt(t, d) { clack(t, d, 1800, 0.35); clack(t + 0.16, d, 2400, 0.3); },
    impact(t, d) { noise(t, 0.05, { f: 3500, vol: 0.22 }, d); },
    ricochet(t, d) { tone(t, 2600, 0.14, { type: 'sine', f2: 900, vol: 0.12 }, d); noise(t, 0.05, { f: 4000, vol: 0.2 }, d); },
    whiz(t, d) { tone(t, 1800, 0.12, { type: 'sine', f2: 700, vol: 0.1 }, d); },
    explosion(t, d) {
      noise(t, 1.0, { type: 'lowpass', f: 1100, f2: 90, vol: 1 }, d); tone(t, 75, 0.8, { f2: 24, vol: 1 }, d);
      noise(t + 0.08, 0.6, { f: 700, f2: 250, vol: 0.4 }, d);
    },
    distant(t, d) { noise(t, 1.2, { type: 'lowpass', f: 260, f2: 80, vol: 0.5, att: 0.02 }, d); tone(t, 55, 0.9, { f2: 30, vol: 0.4 }, d); },
    step(t, d) { noise(t, 0.07, { type: 'lowpass', f: 520, vol: 0.2 }, d); },
    throw(t, d) { noise(t, 0.22, { f: 700, f2: 1400, vol: 0.18, att: 0.08 }, d); },
    pin(t, d) { clack(t, d, 3000, 0.3); },
    knife(t, d) { noise(t, 0.12, { type: 'highpass', f: 3500, f2: 6000, vol: 0.25 }, d); },
    hurt(t, d) { noise(t, 0.12, { f: 500, vol: 0.4 }, d); tone(t, 180, 0.15, { type: 'sawtooth', f2: 90, vol: 0.25 }, d); },
    death(t, d) { tone(t, 200, 0.3, { type: 'sawtooth', f2: 60, vol: 0.15 }, d); noise(t, 0.2, { f: 400, vol: 0.2 }, d); },
    hit(t, d) { tone(t, 1500, 0.04, { type: 'square', vol: 0.09 }, d); },
    pickup(t, d) { tone(t, 700, 0.09, { type: 'triangle', f2: 1200, vol: 0.2 }, d); },
    heal(t, d) { tone(t, 440, 0.4, { type: 'sine', f2: 880, vol: 0.18 }, d); },
    alert(t, d) { tone(t, 880, 0.1, { type: 'square', vol: 0.12 }, d); tone(t + 0.12, 660, 0.14, { type: 'square', vol: 0.12 }, d); },
    spotted(t, d) { tone(t, 420, 0.3, { type: 'sawtooth', f2: 760, vol: 0.18 }, d); },
    beep(t, d) { tone(t, 1200, 0.08, { type: 'sine', vol: 0.14 }, d); },
    radio(t, d) { noise(t, 0.2, { f: 1800, q: 3, vol: 0.12 }, d); tone(t + 0.05, 900, 0.07, { type: 'sine', vol: 0.1 }, d); },
    ui(t, d) { tone(t, 620, 0.05, { type: 'square', vol: 0.07 }, d); },
    hover(t, d) { tone(t, 420, 0.025, { type: 'square', vol: 0.03 }, d); },
    win(t, d) { [262, 330, 392, 523].forEach((f, i) => tone(t + i * 0.16, f, 0.5, { type: 'triangle', vol: 0.22 }, d)); },
    lose(t, d) { [330, 294, 247, 196].forEach((f, i) => tone(t + i * 0.28, f, 0.7, { type: 'sawtooth', vol: 0.12 }, d)); }
  };
  const GAP = { garand: 0.04, thompson: 0.035, bar: 0.04, grease: 0.04, mg: 0.04, step: 0.12, impact: 0.035, ricochet: 0.06, whiz: 0.1, hit: 0.05, hurt: 0.15, death: 0.1 };

  A.play = function (name, o) {
    if (!ok) return;
    o = o || {};
    const r = R[name]; if (!r) return;
    try {
      const now = ctx.currentTime;
      if (now - (lastPlay[name] || 0) < (GAP[name] || 0.015)) return;
      lastPlay[name] = now;
      if (voices > 26) return;
      voices++; setTimeout(() => { voices--; }, 400);
      const out = ctx.createGain(); out.gain.value = o.vol == null ? 1 : o.vol;
      if (o.pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner(); p.pan.value = U.clamp(o.pan, -1, 1); out.connect(p); p.connect(sfxG);
      } else out.connect(sfxG);
      r(now + 0.001, out, o);
    } catch (e) { /* never let audio break gameplay */ }
  };
  /** Positional one-shot: attenuated by distance, panned by horizontal offset from the listener. */
  A.playAt = function (name, x, y, o) {
    if (!ok) return;
    o = o || {};
    const L = A.listener, dx = x - L.x, dy = y - L.y, d = Math.hypot(dx, dy), range = o.range || 950;
    if (d > range) return;
    A.play(name, { pf: o.pf, last: o.last, vol: Math.pow(1 - d / range, 1.4) * (o.vol == null ? 1 : o.vol), pan: dx / 700 });
  };

  // ---- ambience: wind loop + random distant gunfire ------------------------
  A.startAmbient = function () {
    A._wantAmb = true;
    if (!ok || ambOn) return;
    ambOn = true;
    try {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.6;
      const g = ctx.createGain(); g.gain.value = 0.07;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
      const lg = ctx.createGain(); lg.gain.value = 170;
      lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      s.connect(f); f.connect(g); g.connect(ambG); s.start();
      A._amb = [s, lfo];
      const tick = () => {
        if (!ambOn) return;
        A.play('distant', { vol: U.rand(0.2, 0.5), pan: U.rand(-0.8, 0.8) });
        distTimer = setTimeout(tick, U.rand(3500, 10000));
      };
      distTimer = setTimeout(tick, 2500);
    } catch (e) { ambOn = false; }
  };
  A.stopAmbient = function () {
    A._wantAmb = false; ambOn = false; clearTimeout(distTimer);
    if (A._amb) { try { A._amb.forEach((n) => n.stop()); } catch (e) { /* already stopped */ } A._amb = null; }
  };

  // ---- generative music: low pad chords, marching drum, tension layer ------
  function pad(t, f, dur) {
    [0, 4].forEach((det) => {
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f; osc.detune.value = det * 3;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.connect(lp); lp.connect(g); g.connect(musicG); osc.start(t); osc.stop(t + dur + 0.1);
    });
  }
  const CHORDS = [[110, 164.8, 220], [87.3, 130.8, 174.6], [98, 146.8, 196], [82.4, 123.5, 164.8]];
  const SCALE = [220, 261.6, 293.7, 329.6, 392, 440];
  function playBeat(t, b, spb) {
    if (b % 8 === 0) CHORDS[Math.floor(b / 8) % 4].forEach((f) => pad(t, f, spb * 8));
    if (b % 4 === 0) tone(t, 78, 0.32, { f2: 38, vol: 0.5 }, musicG);
    if (musicMode !== 'menu' && b % 4 === 2) noise(t, 0.09, { f: 1900, vol: 0.16 }, musicG);
    if (A.tension > 0.35 && b % 2 === 1) noise(t, 0.05, { f: 3200, vol: 0.07 * A.tension }, musicG);
    if (b % 8 === 4 && (musicMode === 'menu' || b % 16 === 12)) tone(t, SCALE[(Math.random() * SCALE.length) | 0], spb * 1.6, { type: 'triangle', vol: 0.07 }, musicG);
  }
  function musicTick() {
    if (!ctx || !musicOn) return;
    const spb = musicMode === 'menu' ? 0.72 : 0.56 - A.tension * 0.12;
    while (nextBeat < ctx.currentTime + 0.35) { playBeat(nextBeat, beat, spb); nextBeat += spb; beat++; }
  }
  A.startMusic = function (mode) {
    musicMode = mode; A._wantMusic = mode;
    if (!ok || musicOn) return;
    musicOn = true; nextBeat = ctx.currentTime + 0.1; beat = 0;
    musicTimer = setInterval(musicTick, 120);
  };
  A.stopMusic = function () { A._wantMusic = null; musicOn = false; clearInterval(musicTimer); };
  A.suspend = function () { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); };
  A.resume = function () { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); };

  IF.Audio = A;
})(window.IF = window.IF || {});
