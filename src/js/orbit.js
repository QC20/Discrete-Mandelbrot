// Pure maths for the Multibrot family  z -> z^d + c.
// Everything here runs in float64 on the CPU and has no DOM dependencies,
// so it can be unit tested in Node (see tests/).

/** Width (in texels) of the reference-orbit texture. Must match compute.frag. */
export const REF_WIDTH = 1024;

/** Squared escape radius. Large so the smooth iteration count is accurate. */
export const BAILOUT = 1e4;

/** Bounding boxes of the Multibrot sets, measured with tools/bounds (|y| is symmetric). */
const BOUNDS = {
  2: [-1.784, 0.432, 1.036],
  3: [-0.696, 0.696, 1.276],
  4: [-1.256, 0.788, 1.096],
  5: [-0.912, 0.912, 0.912],
  6: [-1.148, 0.960, 1.088],
  7: [-0.988, 0.988, 1.112],
  8: [-1.100, 1.004, 1.072],
};

/**
 * A framing that shows the whole set for a given degree.
 * zoom is defined so that the visible half-height is 1.5 / zoom.
 */
export function homeView(degree) {
  const d = Math.min(8, Math.max(2, Math.round(degree)));
  const [x0, x1, ymax] = BOUNDS[d];
  return { cx: (x0 + x1) / 2, cy: 0, zoom: 1.5 / (ymax * 1.22), rot: 0 };
}

/** Julia sets are framed around the origin. */
export function juliaHomeView() {
  return { cx: 0, cy: 0, zoom: 0.9, rot: 0 };
}

/** (zr + i zi)^d for integer d >= 1, returned as [re, im]. */
export function cpowInt(zr, zi, d) {
  let r = zr, i = zi;
  for (let k = 1; k < d; k++) {
    const t = r * zr - i * zi;
    i = r * zi + i * zr;
    r = t;
  }
  return [r, i];
}

/** Complex power for any real exponent (principal branch). */
export function cpowReal(zr, zi, d) {
  if (Number.isInteger(d)) return cpowInt(zr, zi, d);
  const r2 = zr * zr + zi * zi;
  if (r2 === 0) return [0, 0];
  const a = Math.atan2(zi, zr) * d;
  const m = Math.pow(r2, d / 2);
  return [m * Math.cos(a), m * Math.sin(a)];
}

/**
 * High-precision reference orbit Z_0 = 0, Z_{n+1} = Z_n^d + C, stored as
 * float32 pairs laid out row-major in a REF_WIDTH-wide texture.
 * Stops early if the orbit escapes; the shader rebases when it runs out.
 */
export function referenceOrbit(cx, cy, degree, maxIter) {
  const cap = maxIter + 1;
  const rows = Math.ceil(cap / REF_WIDTH);
  const data = new Float32Array(rows * REF_WIDTH * 2);
  let zr = 0, zi = 0, n = 1;
  for (let i = 0; i < maxIter; i++) {
    const p = cpowInt(zr, zi, degree);
    zr = p[0] + cx;
    zi = p[1] + cy;
    data[2 * n] = zr;
    data[2 * n + 1] = zi;
    n++;
    if (zr * zr + zi * zi > BAILOUT) break;
  }
  return { data, length: n, rows };
}

/**
 * Smooth escape time of a single point, or -1 if it did not escape.
 * Julia mode iterates z0 = p with a fixed c.
 */
export function escapeTime(pr, pi, degree, maxIter, julia = null) {
  let zr = julia ? pr : 0, zi = julia ? pi : 0;
  const cr = julia ? julia[0] : pr, ci = julia ? julia[1] : pi;
  const intDeg = Number.isInteger(degree);
  for (let i = 0; i < maxIter; i++) {
    const r2 = zr * zr + zi * zi;
    if (r2 > BAILOUT) return i + 1 - Math.log(0.5 * Math.log(r2)) / Math.log(degree);
    const p = intDeg ? cpowInt(zr, zi, degree) : cpowReal(zr, zi, degree);
    zr = p[0] + cr;
    zi = p[1] + ci;
  }
  return -1;
}

/** The orbit of one point (for the probe overlay and sonification). */
export function pointOrbit(pr, pi, degree, maxPoints, julia = null) {
  let zr = julia ? pr : 0, zi = julia ? pi : 0;
  const cr = julia ? julia[0] : pr, ci = julia ? julia[1] : pi;
  const pts = [[zr, zi]];
  for (let i = 0; i < maxPoints; i++) {
    const p = cpowReal(zr, zi, degree);
    zr = p[0] + cr;
    zi = p[1] + ci;
    pts.push([zr, zi]);
    if (zr * zr + zi * zi > 16) return { points: pts, escaped: true };
  }
  return { points: pts, escaped: false };
}

/** Iteration budget that grows with depth. `boost` is the user's detail multiplier. */
export function autoIterations(zoom, degree, boost = 1) {
  const depth = Math.max(0, Math.log10(Math.max(zoom, 1)));
  const base = degree >= 4 ? 120 : 200;
  return Math.round(Math.min(20000, Math.max(32, base * (1 + 0.55 * depth) * boost)));
}

/**
 * How visually rich is a view? Shannon entropy of quantised escape bands on a
 * coarse grid, multiplied by spatial coherence (how often neighbouring samples
 * fall in the same or an adjacent band). Entropy alone rewards static; the
 * coherence term favours structure: spirals, filaments and mini sets.
 */
export function scoreView(cx, cy, zoom, degree, grid = 12, aspect = 1.6) {
  const half = 1.5 / zoom;
  const maxIter = autoIterations(zoom, degree, 1.5);
  const keys = new Array(grid * grid);
  const bins = new Map();
  let inside = 0;
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const x = cx + ((i + 0.5) / grid - 0.5) * 2 * half * aspect;
      const y = cy + ((j + 0.5) / grid - 0.5) * 2 * half;
      const mu = escapeTime(x, y, degree, maxIter);
      const key = mu < 0 ? -10 : Math.floor(Math.sqrt(mu) * 3);
      if (mu < 0) inside++;
      keys[j * grid + i] = key;
      bins.set(key, (bins.get(key) || 0) + 1);
    }
  }
  const total = grid * grid;
  let h = 0;
  for (const n of bins.values()) {
    const p = n / total;
    h -= p * Math.log2(p);
  }
  let pairs = 0, coherent = 0;
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const k = keys[j * grid + i];
      if (i + 1 < grid) { pairs++; if (Math.abs(keys[j * grid + i + 1] - k) <= 1) coherent++; }
      if (j + 1 < grid) { pairs++; if (Math.abs(keys[(j + 1) * grid + i] - k) <= 1) coherent++; }
    }
  }
  const coherence = coherent / pairs;
  const fi = inside / total;
  if (fi > 0.85) return 0;
  return h * Math.pow(coherence, 1.25) * (fi > 0.002 && fi < 0.12 ? 1.2 : fi >= 0.12 ? 0.8 : 1);
}

/** Small seeded PRNG so discoveries can be reproduced. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Autopilot in the spirit of XaoS: descend from the whole set, at each step
 * choosing the most visually complex of several random sub-views.
 */
export function discover(degree, rng = Math.random, { maxDepth = 1e10, aspect = 1.6 } = {}) {
  const home = homeView(degree);
  let { cx, cy, zoom } = home;
  const steps = 4 + Math.floor(rng() * 8);
  for (let s = 0; s < steps; s++) {
    const factor = 4 + rng() * 8;
    const nz = zoom * factor;
    if (nz > maxDepth) break;
    const half = 1.5 / zoom;
    let best = null;
    for (let k = 0; k < 14; k++) {
      const x = cx + (rng() - 0.5) * 2 * half * aspect * 0.9;
      const y = cy + (rng() - 0.5) * 2 * half * 0.9;
      const score = scoreView(x, y, nz, degree, 10, aspect);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (!best || best.score < 0.6) break;
    cx = best.x;
    cy = best.y;
    zoom = nz;
  }
  return { cx, cy, zoom, rot: 0 };
}
