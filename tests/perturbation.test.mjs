// Mirrors compute.frag's perturbation loop in float32 (Math.fround) and checks
// it against direct float64 iteration, at shallow and deep zoom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { referenceOrbit, escapeTime, REF_WIDTH, BAILOUT, mulberry32 } from '../src/js/orbit.js';

const f = Math.fround;
const cmul = (a, b) => [f(f(a[0] * b[0]) - f(a[1] * b[1])), f(f(a[0] * b[1]) + f(a[1] * b[0]))];
const add = (a, b) => [f(a[0] + b[0]), f(a[1] + b[1])];
const dot = (a) => f(f(a[0] * a[0]) + f(a[1] * a[1]));

function perturb(ref, dc, degree, maxIter) {
  let dz = [0, 0];
  let m = 0;
  const at = (i) => [ref.data[2 * i], ref.data[2 * i + 1]];
  for (let i = 0; i < maxIter; i++) {
    let Z = at(m);
    const z = add(Z, dz);
    const r2 = dot(z);
    if (r2 > BAILOUT) return i + 1 - Math.log(0.5 * Math.log(r2)) / Math.log(degree);
    if (r2 < dot(dz) || m >= ref.length - 1) { dz = z; Z = [0, 0]; m = 0; }
    let s = [1, 0], zp = [1, 0];
    for (let k = 1; k < degree; k++) { zp = cmul(zp, Z); s = add(cmul(s, z), zp); }
    dz = add(cmul(dz, s), dc);
    m++;
  }
  return -1;
}

// Near the boundary the dynamics are chaotic: two correct methods (or even
// float64 direct iteration, which is not exact at 10^11 either) can disagree
// on the escape count of individual points. So we check what the image is
// made of: the inside/outside classification, and the *median* escape error.
function compare(cx, cy, zoom, degree, maxIter, n = 400) {
  const ref = referenceOrbit(cx, cy, degree, maxIter);
  const rng = mulberry32(7);
  const half = 1.5 / zoom;
  let same = 0;
  const rel = [];
  for (let k = 0; k < n; k++) {
    const ox = (rng() - 0.5) * 2 * half, oy = (rng() - 0.5) * 2 * half;
    const a = perturb(ref, [f(ox), f(oy)], degree, maxIter);
    const b = escapeTime(cx + ox, cy + oy, degree, maxIter);
    if ((a < 0) === (b < 0)) {
      same++;
      if (b > 0) rel.push(Math.abs(a - b) / b);
    }
  }
  rel.sort((x, y) => x - y);
  return { classes: same / n, median: rel.length ? rel[rel.length >> 1] : 0 };
}

const agreement = (...args) => {
  const r = compare(...args);
  return r.median < 0.01 ? r.classes : 0;
};

test('reference orbit layout matches the shader texture', () => {
  const ref = referenceOrbit(-0.2, 0.1, 4, 3000);
  assert.equal(ref.data.length, ref.rows * REF_WIDTH * 2);
  assert.equal(ref.data[0], 0);
  assert.ok(ref.length > 1 && ref.length <= 3001);
});

for (const degree of [2, 3, 4, 5]) {
  test(`perturbation agrees with direct iteration at shallow zoom (d=${degree})`, () => {
    assert.ok(agreement(-0.2, 0.3, 2, degree, 300) > 0.97);
  });
}

test('perturbation stays accurate at 10^8 (z^4, boundary location)', () => {
  const r = compare(0.6198463270189506, -1.073717668609404, 6.49e8, 4, 1200);
  assert.ok(r.classes > 0.95 && r.median < 0.01, JSON.stringify(r));
});

test('perturbation stays accurate at 10^11 (z^2, seahorse valley)', () => {
  const r = compare(-0.743643887037151, 0.13182590420533, 1e11, 2, 4000, 200);
  assert.ok(r.classes > 0.95 && r.median < 0.01, JSON.stringify(r));
});

test('reference that escapes early still works thanks to rebasing', () => {
  // Centre well outside the set: the reference escapes in a few steps.
  assert.ok(agreement(0.9, 0.9, 30, 4, 300) > 0.97);
});
