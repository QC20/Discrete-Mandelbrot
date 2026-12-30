import { test } from 'node:test';
import assert from 'node:assert/strict';
import { View } from '../src/js/view.js';
import { flight } from '../src/js/flight.js';

const near = (a, b, eps) => Math.abs(a - b) <= eps;

function makeView() {
  const v = new View({ cx: -0.2, cy: 0.1, zoom: 2, rot: 0 });
  v.setSize(1200, 800);
  return v;
}

test('toComplex and toScreen are inverses, with rotation', () => {
  const v = makeView();
  v.set({ cx: 0.3, cy: -0.4, zoom: 1e6, rot: 0.7 });
  const [re, im] = v.toComplex(123, -45);
  const [sx, sy] = v.toScreen(re, im);
  assert.ok(near(sx, 123, 1e-4) && near(sy, -45, 1e-4));
});

test('zooming keeps the point under the cursor fixed while easing', () => {
  const v = makeView();
  const anchor = [250, -120];
  const before = v.toComplex(...anchor);
  v.zoomAt(...anchor, 8);
  for (let i = 0; i < 30; i++) {
    v.step(1 / 60);
    const now = v.toComplex(...anchor);
    assert.ok(near(now[0], before[0], 1e-12) && near(now[1], before[1], 1e-12), `frame ${i}`);
  }
  for (let i = 0; i < 200; i++) v.step(1 / 60);
  assert.ok(near(v.zoom, 16, 1e-9), `zoom ${v.zoom}`);
});

test('rotating about a point keeps that point fixed', () => {
  const v = makeView();
  const before = v.toComplex(-300, 200);
  v.rotateAt(-300, 200, 1.1, true);
  const after = v.toComplex(-300, 200);
  assert.ok(near(after[0], before[0], 1e-12) && near(after[1], before[1], 1e-12));
});

test('panning moves content 1:1 with the pointer', () => {
  const v = makeView();
  const p = v.toComplex(100, 100);
  v.pan(40, -25);
  const q = v.toComplex(140, 75);
  assert.ok(near(p[0], q[0], 1e-12) && near(p[1], q[1], 1e-12));
});

test('zoom is clamped to the precision limit', () => {
  const v = makeView();
  v.zoomAt(0, 0, 1e30, true);
  assert.ok(v.zoom <= 1e13 * 1.0001);
});

test('flights start and end exactly at their endpoints', () => {
  const a = { cx: -0.234, cy: 0, zoom: 1.1, rot: 0 };
  const b = { cx: 0.7979609915887583, cy: 0.8047581696673038, zoom: 1.22e8, rot: 0.5 };
  const f = flight(a, b);
  const s = f.at(0), e = f.at(1);
  assert.ok(near(s.cx, a.cx, 1e-12) && near(s.zoom, a.zoom, 1e-9));
  assert.deepEqual([e.cx, e.cy, e.zoom, e.rot], [b.cx, b.cy, b.zoom, b.rot]);
  assert.ok(f.duration > 1 && f.duration <= 16);
});

test('a long flight zooms out on the way (van Wijk–Nuij arc)', () => {
  const a = { cx: -1, cy: 0, zoom: 1000, rot: 0 };
  const b = { cx: 1, cy: 0, zoom: 1000, rot: 0 };
  const mid = flight(a, b).at(0.5);
  assert.ok(mid.zoom < 10, `mid-flight zoom ${mid.zoom}`);
  assert.ok(near(mid.cx, 0, 1e-6));
});

test('pure zoom flight keeps the centre', () => {
  const a = { cx: 0.25, cy: 0.5, zoom: 1, rot: 0 };
  const b = { cx: 0.25, cy: 0.5, zoom: 1e9, rot: 0 };
  const f = flight(a, b);
  for (const t of [0.1, 0.5, 0.9]) {
    const p = f.at(t);
    assert.equal(p.cx, 0.25);
    assert.ok(p.zoom > 1 && p.zoom < 1e9);
  }
});
