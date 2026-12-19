// Music and sound effects generated live with Web Audio: a 124 BPM synth track plus game sounds.

const ROOTS = [57, 53, 48, 55]; // A F C G (midi), one chord per bar
const CHORDS = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]];
const ARP = [0, 2, 1, 2, 0, 2, 1, 3, 0, 2, 1, 2, 3, 2, 1, 2];
const BASS = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAudioSynth(beatClock) {
  let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null, delay = null;
  let engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
  let nextStep = 0, stepIndex = 0, timer = null, intensity = 1, storm = false;
  const stepSec = beatClock.beatSec / 4;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.7;
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    // Simple tempo-synced echo for space.
    delay = ctx.createDelay(1);
    delay.delayTime.value = beatClock.beatSec * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.25;
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(master);
    musicBus.connect(master);
    sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    // Engine drone.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 400;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain).connect(sfxBus);
    engineOsc.start();
    engineOsc2.start();
    // Lock the beat clock to the audio clock.
    const origin = ctx.currentTime + 0.15;
    beatClock.useSource(() => ctx.currentTime, origin);
    nextStep = origin;
    stepIndex = 0;
    timer = setInterval(schedule, 25);
  }

  function env(gainNode, t, a, peak, dec) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + a);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  function tone(type, freq, t, dur, vol, bus = musicBus, filterHz = 0, toDelay = false) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    env(g, t, 0.005, vol, dur);
    let node = o;
    if (filterHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, t);
      f.Q.value = 6;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(bus);
    if (toDelay) g.connect(delay);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  function noise(t, dur, vol, hp, bus = musicBus) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = ctx.createGain();
    env(g, t, 0.002, vol, dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  function kick(t) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    env(g, t, 0.002, 0.9, 0.28);
    o.connect(g).connect(musicBus);
    o.start(t);
    o.stop(t + 0.35);
  }

  function playStep(t, i) {
    const bar = Math.floor(i / 16) % 4;
    const st = i % 16;
    const root = ROOTS[bar];
    const chord = CHORDS[bar];
    if (st % 4 === 0) kick(t);
    if (st % 4 === 2) noise(t, 0.05, 0.18 * intensity, 7000);
    if (st === 4 || st === 12) {
      noise(t, 0.16, 0.35, 1800);
      tone('triangle', 190, t, 0.08, 0.2);
    }
    if (BASS[st]) tone('sawtooth', midiHz(root - 24), t, stepSec * 1.6, 0.32, musicBus, 520);
    const arpNote = root + 12 + (ARP[st] < 3 ? chord[ARP[st]] : 12);
    if (intensity > 0.5) tone('square', midiHz(arpNote), t, stepSec * 0.9, 0.06, musicBus, 2400, true);
    if (st === 0) {
      for (const n of chord) {
        for (const det of [-6, 6]) {
          const o = tone('sawtooth', midiHz(root + n), t, beatClock.beatSec * 3.6, 0.035, musicBus, 1200);
          o.detune.value = det;
        }
      }
    }
    if (storm && st === 0 && bar % 2 === 1) noise(t, 1.4, 0.25, 80);
  }

  function schedule() {
    if (!ctx) return;
    while (nextStep < ctx.currentTime + 0.12) {
      playStep(nextStep, stepIndex);
      nextStep += stepSec;
      stepIndex++;
    }
  }

  function sfx(fn) {
    if (!ctx) return;
    fn(ctx.currentTime + 0.01);
  }

  return {
    start,
    get running() {
      return !!ctx;
    },
    setMood(m) {
      storm = m === 'storm';
      intensity = m === 'calm' ? 0.4 : 1;
    },
    setEngine(throttle, speed, on) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(48 + throttle * 50 + speed * 0.3, t, 0.1);
      engineOsc2.frequency.setTargetAtTime(24 + throttle * 25 + speed * 0.15, t, 0.1);
      engineFilter.frequency.setTargetAtTime(250 + throttle * 900, t, 0.1);
      engineGain.gain.setTargetAtTime(on ? 0.05 + throttle * 0.07 : 0, t, 0.08);
    },
    ring: () => sfx((t) => { tone('sine', 880, t, 0.25, 0.25, sfxBus); tone('sine', 1320, t + 0.06, 0.3, 0.18, sfxBus, 0, true); }),
    perfect: () => sfx((t) => { [0, 4, 7, 12].forEach((n, k) => tone('square', midiHz(81 + n), t + k * 0.045, 0.18, 0.12, sfxBus, 5000, true)); }),
    miss: () => sfx((t) => tone('sawtooth', 160, t, 0.3, 0.2, sfxBus, 700)),
    boost: () => sfx((t) => { noise(t, 0.35, 0.3, 600, sfxBus); tone('sawtooth', 220, t, 0.3, 0.12, sfxBus, 1500); }),
    fuel: () => sfx((t) => { tone('triangle', 660, t, 0.15, 0.25, sfxBus); tone('triangle', 990, t + 0.1, 0.25, 0.25, sfxBus); }),
    stall: () => sfx((t) => tone('square', 1200, t, 0.12, 0.12, sfxBus)),
    scrape: () => sfx((t) => noise(t, 0.18, 0.4, 2500, sfxBus)),
    hit: () => sfx((t) => { noise(t, 0.4, 0.6, 300, sfxBus); tone('sawtooth', 90, t, 0.4, 0.3, sfxBus, 600); }),
    crash: () => sfx((t) => { noise(t, 1.6, 0.9, 60, sfxBus); tone('sawtooth', 70, t, 1.2, 0.4, sfxBus, 300); }),
    touchdown: () => sfx((t) => { noise(t, 0.25, 0.4, 900, sfxBus); tone('sine', 523, t + 0.2, 0.4, 0.2, sfxBus, 0, true); tone('sine', 784, t + 0.32, 0.6, 0.2, sfxBus, 0, true); }),
    click: () => sfx((t) => tone('square', 1500, t, 0.04, 0.08, sfxBus)),
    thunder: () => sfx((t) => noise(t, 1.8, 0.5, 40, sfxBus)),
  };
}
