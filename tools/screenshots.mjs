// Renders README screenshots with headless Chrome (SwiftShader, no GPU needed).
//   python3 -m http.server 8123 &   then   node tools/screenshots.mjs [outDir]
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PRESETS } from '../src/js/style.js';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.BASE || 'http://localhost:8123/';
const out = resolve(process.argv[2] || 'src/assets/screenshots');
mkdirSync(out, { recursive: true });

const spots = {
  whole: { x: -0.234, y: 0, z: 0.05 },
  satellite: { x: 0.6145378337346409, y: -1.0644107512017131, z: 1.72 },
  deep: { x: 0.7979609915887583, y: 0.8047581696673038, z: 8.09 },
};

function shot(name, spot, p, size = '1200,720') {
  const style = [p.shape, p.color, p.palette, p.cell, p.dither ? 1 : 0, p.density].join('_');
  const url = `${BASE}?ui=0#x=${spot.x}&y=${spot.y}&z=${spot.z}&d=4&s=${style}`;
  execFileSync(CHROME, [
    '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'dm-'))}`, `--window-size=${size}`,
    '--virtual-time-budget=5000', `--screenshot=${join(out, `${name}.png`)}`, url,
  ], { stdio: 'ignore' });
  console.log('wrote', name);
}

const only = process.env.ONLY;
for (const p of PRESETS) {
  if (only && !only.split(',').includes(p.key)) continue;
  shot(p.key, p.key === 'original' ? spots.whole : spots.satellite, p);
}
if (!only) shot('deep', spots.deep, PRESETS[1]);
