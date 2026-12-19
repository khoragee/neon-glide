// Tempo and beat timing. Follows the audio clock when music is playing so the visuals stay locked to it.

export function createBeatClock(bpm = 124) {
  const clock = {
    bpm,
    beatSec: 60 / bpm,
    origin: 0,
    source: () => performance.now() / 1000,
    frozenAt: null,

    now() {
      return this.frozenAt ?? this.source();
    },
    // Beats since the origin, as a float.
    beat(t = this.now()) {
      return (t - this.origin) / this.beatSec;
    },
    phase(t = this.now()) {
      const b = this.beat(t);
      return b - Math.floor(b);
    },
    beatIndex(t = this.now()) {
      return Math.floor(this.beat(t));
    },
    // Signed seconds from t to the nearest beat (negative = early).
    offsetToNearestBeat(t = this.now()) {
      const b = this.beat(t);
      return (b - Math.round(b)) * this.beatSec;
    },
    isOnBeat(windowSec = 0.11, t = this.now()) {
      return Math.abs(this.offsetToNearestBeat(t)) <= windowSec;
    },
    // 1 at the beat, decaying to 0: drives ring pulses and the beat meter.
    pulse(t = this.now()) {
      return Math.exp(-this.phase(t) * 5);
    },
    useSource(fn, origin) {
      this.source = fn;
      this.origin = origin;
    },
    freeze(t) {
      this.frozenAt = t;
    },
  };
  return clock;
}
