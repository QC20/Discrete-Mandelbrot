// Orbit sonification, after CodeParade's Fractal Sound Explorer: the orbit of
// the point under the cursor is played directly as a stereo waveform
// (left = Re z, right = Im z). Periodic orbits inside the set become pitched
// tones whose pitch is set by the period; chaotic orbits near the boundary
// become noisy timbres; escaping orbits are a short click.

const STEP = 6;           // audio samples per orbit point (lower = higher pitch)
const MAX_POINTS = 4000;

export class OrbitSynth {
  constructor() {
    this.ctx = null;
    this.gain = null;
    this.source = null;
    this.enabled = false;
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  async enable() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6000;
      this.gain.connect(lp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.enabled = true;
    return true;
  }

  disable() {
    this.enabled = false;
    this.stop();
  }

  /** points: [[re, im], ...] */
  play(points, escaped) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    // Skip the transient so periodic orbits loop cleanly.
    const pts = points.length > 64 && !escaped ? points.slice(32, 32 + MAX_POINTS) : points.slice(0, MAX_POINTS);
    if (pts.length < 2) return;
    let mx = 0, my = 0;
    for (const [x, y] of pts) { mx += x; my += y; }
    mx /= pts.length; my /= pts.length;
    let peak = 1e-9;
    for (const [x, y] of pts) peak = Math.max(peak, Math.abs(x - mx), Math.abs(y - my));
    const n = pts.length * STEP;
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      for (let k = 0; k < STEP; k++) {
        const t = k / STEP;
        L[i * STEP + k] = Math.max(-1, Math.min(1, ((a[0] + (b[0] - a[0]) * t) - mx) / peak));
        R[i * STEP + k] = Math.max(-1, Math.min(1, ((a[1] + (b[1] - a[1]) * t) - my) / peak));
      }
    }
    const now = ctx.currentTime;
    const old = this.source;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !escaped;
    src.connect(this.gain);
    src.start(now);
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(escaped ? 0.18 : 0.28, now, 0.015);
    if (escaped) this.gain.gain.setTargetAtTime(0, now + 0.12, 0.05);
    if (old) { try { old.stop(now + 0.03); } catch { /* already stopped */ } }
    this.source = src;
  }

  stop() {
    if (!this.ctx || !this.source) return;
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(0, now, 0.04);
    const s = this.source;
    this.source = null;
    try { s.stop(now + 0.25); } catch { /* already stopped */ }
  }
}
