// Offline search for visually rich locations, used to curate src/js/locations.js.
//   node tools/find-locations.mjs [degree] [count]
// Combines two strategies: the runtime "discover" autopilot (entropy-guided descent)
// and Newton's method on hyperbolic-component nuclei (centres of mini Multibrots).
import { discover, scoreView, escapeTime, cpowInt, autoIterations, mulberry32 } from '../src/js/orbit.js';

const degree = Number(process.argv[2] || 4);
const count = Number(process.argv[3] || 12);

// Newton iteration for a nucleus of period p: solve z_p(c) = 0.
function nucleus(c0r, c0i, p, d) {
  let cr = c0r, ci = c0i;
  for (let it = 0; it < 60; it++) {
    let zr = 0, zi = 0, dr = 0, di = 0;
    for (let k = 0; k < p; k++) {
      // dz' = d z^(d-1) dz + 1
      const [pr, pi] = cpowInt(zr, zi, d - 1);
      const ndr = d * (pr * dr - pi * di) + 1, ndi = d * (pr * di + pi * dr);
      const [qr, qi] = cpowInt(zr, zi, d);
      zr = qr + cr; zi = qi + ci; dr = ndr; di = ndi;
      if (zr * zr + zi * zi > 1e6) return null;
    }
    const den = dr * dr + di * di;
    if (den === 0) return null;
    const sr = (zr * dr + zi * di) / den, si = (zi * dr - zr * di) / den;
    cr -= sr; ci -= si;
    if (sr * sr + si * si < 1e-30) return [cr, ci];
  }
  return null;
}

// Pick a zoom where the mini fills a modest part of the frame.
function frameMini(cr, ci, d) {
  for (let z = 10; z < 1e12; z *= 1.5) {
    const half = 1.5 / z; let inside = 0; const g = 24;
    const it = autoIterations(z, d, 2);
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      if (escapeTime(cr + ((i + .5) / g - .5) * 2 * half * 1.6, ci + ((j + .5) / g - .5) * 2 * half, d, it) < 0) inside++;
    }
    if (inside / (g * g) > 0.12) return z / 1.5;
  }
  return null;
}

const found = [];
const rng = mulberry32(20261228 + degree);
for (let t = 0; t < 70; t++) {
  const v = discover(degree, rng, { maxDepth: 1e9 });
  if (v.zoom < 20) continue;
  found.push({ ...v, score: scoreView(v.cx, v.cy, v.zoom, degree, 24), kind: 'boundary' });
}
for (let t = 0; t < 300 && found.filter(f => f.kind === 'mini').length < count; t++) {
  const p = 3 + Math.floor(rng() * 30);
  const n = nucleus((rng() - .5) * 2.4 - 0.2, (rng() - .5) * 2.4, p, degree);
  if (!n || escapeTime(n[0], n[1], degree, 4000) >= 0) continue;
  const z = frameMini(n[0], n[1], degree);
  if (!z || z < 30) continue;
  found.push({ cx: n[0], cy: n[1], zoom: z, rot: 0, score: scoreView(n[0], n[1], z, degree, 24), kind: 'mini', period: p });
}
found.sort((a, b) => b.score - a.score);
// Keep a balance of boundary spirals and mini Multibrots, and avoid near-duplicates.
const picked = [];
for (const kind of ['boundary', 'mini']) {
  let n = 0;
  for (const f of found) {
    if (f.kind !== kind) continue;
    if (picked.some(p => Math.hypot(p.cx - f.cx, p.cy - f.cy) < 3 / Math.max(p.zoom, f.zoom) * 20)) continue;
    picked.push(f);
    if (++n >= Math.ceil(count / 2)) break;
  }
}
picked.sort((a, b) => a.zoom - b.zoom);
for (const p of picked) console.log(JSON.stringify({ kind: p.kind, period: p.period, cx: p.cx, cy: p.cy, zoom: +p.zoom.toPrecision(3), score: +p.score.toFixed(2) }));
