import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeState, decodeState } from '../src/js/state.js';
import { addTextChunks, crc32 } from '../src/js/png.js';
import { homeView, scoreView, discover, mulberry32, autoIterations } from '../src/js/orbit.js';
import { scaleAnalogy, PRESETS, PALETTES, SHAPES, COLOR_MODES } from '../src/js/style.js';

test('URL state round-trips at full double precision', () => {
  const s = {
    cx: 0.7979609915887583, cy: -0.8047581696673038, zoom: 1.22e12, rot: 0.25, degree: 4,
    julia: true, juliaC: [0.505, -0.62], iterBoost: 1.5,
    style: { shape: 'halftone', color: 'tone', palette: 'riso', cell: 9, dither: false, density: 1.6 },
  };
  const d = decodeState(`#${encodeState(s)}`);
  assert.equal(d.cx, s.cx);
  assert.equal(d.cy, s.cy);
  assert.ok(Math.abs(Math.log10(d.zoom) - Math.log10(s.zoom)) < 1e-4);
  assert.equal(d.degree, 4);
  assert.deepEqual(d.juliaC, s.juliaC);
  assert.deepEqual(d.style, s.style);
});

test('decodeState ignores garbage', () => {
  assert.deepEqual(decodeState('#x=abc&z=&s=nope'), {});
  assert.equal(decodeState('#d=99').degree, 8);
});

test('crc32 matches the PNG reference value', () => {
  assert.equal(crc32(Uint8Array.from('IEND', (c) => c.charCodeAt(0))), 0xae426082);
});

test('tEXt chunks are inserted after IHDR with valid lengths', () => {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  const ihdr = new Uint8Array(25);
  ihdr.set([0, 0, 0, 13, 73, 72, 68, 82]);
  const png = Uint8Array.from([...sig, ...ihdr, 0, 0, 0, 0, 73, 69, 78, 68, 0xae, 0x42, 0x60, 0x82]);
  const out = addTextChunks(png, { Source: 'https://example.org/#x=1' });
  const dv = new DataView(out.buffer);
  const len = dv.getUint32(33);
  assert.equal(String.fromCharCode(...out.subarray(37, 41)), 'tEXt');
  assert.equal(out.length, png.length + 12 + len);
});

test('home views frame every degree', () => {
  for (let d = 2; d <= 8; d++) {
    const h = homeView(d);
    assert.ok(h.zoom > 0.8 && h.zoom < 1.6, `d=${d}`);
  }
});

test('structured views outscore static and empty ones', () => {
  const empty = scoreView(5, 5, 10, 4);             // far outside: one flat band
  const inside = scoreView(0, 0, 50, 4);            // deep inside the main body
  const mini = scoreView(0.6145378337346409, -1.0644107512017131, 60, 4);
  assert.equal(inside, 0);
  assert.ok(mini > empty, `${mini} vs ${empty}`);
});

test('discover is reproducible with a seeded generator', () => {
  const a = discover(4, mulberry32(42));
  const b = discover(4, mulberry32(42));
  assert.deepEqual(a, b);
  assert.ok(a.zoom >= homeView(4).zoom);
});

test('iteration budget grows with depth', () => {
  assert.ok(autoIterations(1e10, 4) > autoIterations(10, 4));
});

test('every preset refers to known styles', () => {
  for (const p of PRESETS) {
    assert.ok(SHAPES.includes(p.shape), p.key);
    assert.ok(COLOR_MODES.includes(p.color), p.key);
    assert.ok(PALETTES[p.palette], p.key);
    assert.ok(PALETTES[p.palette].colors.length <= 8, p.key);
  }
});

test('scale analogies are monotonic in depth', () => {
  assert.equal(scaleAnalogy(1), 'the Earth');
  assert.equal(scaleAnalogy(1e17), 'an atom');
});
