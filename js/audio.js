// Synthesized sound effects and procedural music (WebAudio, no asset files).
'use strict';
const Sound = (() => {
  let ac = null, master, musicBus, sfxBus, noiseBuf, last = {}, seq = null;

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain(); master.connect(ac.destination);
    const comp = ac.createDynamicsCompressor(); comp.connect(master);
    musicBus = ac.createGain(); musicBus.connect(comp);
    sfxBus = ac.createGain(); sfxBus.connect(comp);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    volumes();
  }
  function volumes() { if (!ac) return; musicBus.gain.value = SAVE.settings.music * .35; sfxBus.gain.value = SAVE.settings.sfx * .6; }

  function tone(type, f0, f1, dur, vol, bus = sfxBus, t = ac.currentTime) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + .02);
  }
  function noise(dur, vol, freq = 1200, q = 1, bus = sfxBus, t = ac.currentTime, type = 'lowpass') {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  }
  // Throttle so hundreds of hits per second don't saturate the audio graph
  function ok(name, gap) { const n = performance.now(); if (n - (last[name] || 0) < gap) return false; last[name] = n; return !!ac; }

  const sfx = {
    beam()   { if (!ok('beam', 90)) return; tone('sawtooth', 180, 620, .35, .18); noise(.5, .25, 2500, 2); },
    blast()  { if (!ok('blast', 50)) return; tone('square', 880, 220, .12, .08); },
    bolt()   { if (!ok('bolt', 60)) return; tone('sine', 1800, 600, .08, .1); },
    slash()  { if (!ok('slash', 60)) return; noise(.15, .3, 4000, 1, sfxBus, ac.currentTime, 'highpass'); },
    hit()    { if (!ok('hit', 35)) return; noise(.06, .25, 1800); tone('square', 220, 90, .05, .05); },
    boom()   { if (!ok('boom', 80)) return; noise(.7, .6, 400); tone('sine', 120, 30, .5, .5); },
    bigboom(){ if (!ok('bigboom', 200)) return; noise(1.6, .9, 300); tone('sine', 90, 20, 1.4, .8); },
    pickup() { if (!ok('pickup', 30)) return; tone('sine', 1200 + Math.random() * 300, 1800, .06, .05); },
    coin()   { if (!ok('coin', 50)) return; tone('square', 1320, 0, .05, .05); tone('square', 1760, 0, .1, .05, sfxBus, ac.currentTime + .05); },
    heal()   { if (!ok('heal', 100)) return; [523, 659, 784].forEach((f, i) => tone('sine', f, 0, .2, .12, sfxBus, ac.currentTime + i * .07)); },
    hurt()   { if (!ok('hurt', 120)) return; tone('sawtooth', 300, 80, .2, .2); },
    level()  { if (!ok('level', 200)) return; [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, 0, .25, .18, sfxBus, ac.currentTime + i * .08)); },
    pick()   { if (!ok('pick', 50)) return; tone('triangle', 660, 990, .12, .15); },
    tp()     { if (!ok('tp', 80)) return; tone('sine', 2400, 300, .12, .12); },
    charge() { if (!ok('charge', 300)) return; tone('sawtooth', 80, 400, 1.2, .15); noise(1.2, .2, 800, 3); },
    transform() { if (!ok('tf', 500)) return; tone('sawtooth', 60, 900, 1.6, .25); noise(2, .5, 1500, 1.5); setTimeout(() => sfx.bigboom(), 900); },
    ult()    { if (!ok('ult', 400)) return; tone('sawtooth', 100, 1200, .8, .3); noise(2.2, .6, 2200, 1); },
    warn()   { if (!ok('warn', 1000)) return; for (let i = 0; i < 3; i++) { tone('square', 440, 0, .25, .15, sfxBus, ac.currentTime + i * .5); tone('square', 330, 0, .25, .15, sfxBus, ac.currentTime + i * .5 + .25); } },
    win()    { if (!ok('win', 1000)) return; [523, 659, 784, 1046, 1318].forEach((f, i) => tone('triangle', f, 0, .5, .2, sfxBus, ac.currentTime + i * .12)); },
    lose()   { if (!ok('lose', 1000)) return; [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, 0, .5, .2, sfxBus, ac.currentTime + i * .2)); },
    click()  { if (!ok('click', 40)) return; tone('square', 900, 0, .04, .06); },
    tri()    { if (!ok('tri', 120)) return; tone('triangle', 660, 1320, .18, .14); noise(.3, .3, 1800, 2); },
    flare()  { if (!ok('flare', 300)) return; tone('sine', 3000, 1200, .4, .14); noise(.4, .2, 6000, 1, sfxBus, ac.currentTime, 'highpass'); },
    kaioken(){ if (!ok('kaioken', 400)) return; tone('sawtooth', 70, 260, .6, .22); noise(.8, .4, 900, 2); },
    hakai()  { if (!ok('hakai', 250)) return; tone('sine', 900, 60, .6, .22); noise(.5, .25, 600, 3); },
    time()   { if (!ok('time', 400)) return; [1568, 1175, 1568, 1175].forEach((f, i) => tone('triangle', f, 0, .12, .1, sfxBus, ac.currentTime + i * .09)); tone('sine', 220, 55, .8, .15); },
    drain()  { if (!ok('drain', 200)) return; tone('sine', 300, 900, .5, .1); },
    ghost()  { if (!ok('ghost', 200)) return; tone('sine', 520, 380, .35, .08); tone('sine', 780, 560, .35, .06); },
  };

  // Music: minor-key loop of bass + drums + arpeggio lead. mode: 'menu' | 'battle' | 'boss'
  function music(mode, cfg = {root: 45, tempo: 132}) {
    if (!ac) return;
    stopMusic();
    const tempo = mode === 'boss' ? cfg.tempo + 18 : mode === 'menu' ? 104 : cfg.tempo;
    const step = 60 / tempo / 2, root = cfg.root;
    const prog = mode === 'boss' ? [0, 1, 0, -2] : [0, -4, -2, -5];  // semitone shifts per bar
    const scale = [0, 3, 5, 7, 10, 12, 15];
    const lead = mode === 'menu' ? [0, -1, 2, -1, 4, -1, 3, 2, 0, -1, 2, -1, 5, 4, 3, -1] : [0, 2, 4, 2, 5, 4, 2, 4, 6, 4, 5, 2, 4, -1, 3, 2];
    let i = 0, next = ac.currentTime + .05;
    const freq = n => 440 * Math.pow(2, (n - 69) / 12);
    seq = setInterval(() => {
      while (next < ac.currentTime + .15) {
        const s = i % 16, bar = Math.floor(i / 16) % 4, sh = prog[bar];
        if (mode !== 'menu') {
          if (s % 4 === 0) { tone('sine', 150, 40, .25, .55, musicBus, next); }
          if (s % 8 === 4) noise(.18, .35, 2000, .7, musicBus, next);
          if (s % 2 === 1 || mode === 'boss') noise(.04, .12, 8000, 1, musicBus, next, 'highpass');
        } else if (s % 8 === 0) tone('sine', 110, 50, .4, .25, musicBus, next);
        const bn = root + sh - 12 + (s % 4 === 2 ? 12 : 0);
        tone(mode === 'menu' ? 'triangle' : 'sawtooth', freq(bn), 0, step * .9, mode === 'menu' ? .12 : .09, musicBus, next);
        const L = lead[s];
        if (L >= 0 && (mode !== 'menu' || s % 2 === 0)) tone(mode === 'boss' ? 'square' : 'triangle', freq(root + 12 + sh + scale[L]), 0, step * 1.6, .06, musicBus, next);
        next += step; i++;
      }
    }, 40);
  }
  function stopMusic() { if (seq) clearInterval(seq); seq = null; }

  return {init, volumes, sfx, music, stopMusic};
})();
