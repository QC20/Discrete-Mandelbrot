// The visual vocabulary. Every palette is small and every renderer quantises,
// because "discrete" is the theme: quantised space, colour and form.
//
// Palette convention: [0] = ink (inside the set), [1] = paper (outside),
// [1..n-1] = the bands that colour the exterior.

export const SHAPES = ['blocks', 'mosaic', 'halftone', 'ascii', 'quadtree'];
export const COLOR_MODES = ['binary', 'bands', 'tone', 'decomposition'];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export const PALETTES = {
  paper:     { name: '1-bit paper',  colors: ['#000000', '#ffffff'] },
  night:     { name: '1-bit night',  colors: ['#ffffff', '#000000'] },
  gameboy:   { name: 'DMG green',    colors: ['#0f380f', '#9bbc0f', '#8bac0f', '#306230'] },
  cga:       { name: 'CGA',          colors: ['#000000', '#ffffff', '#55ffff', '#ff55ff'] },
  amber:     { name: 'Amber CRT',    colors: ['#ffb000', '#140900', '#5c3a00', '#a86c00'] },
  phosphor:  { name: 'P1 phosphor',  colors: ['#33ff66', '#020c04', '#0d4a1c', '#1f9a3c'] },
  riso:      { name: 'Risograph',    colors: ['#1d1d6e', '#f4efe4', '#ff48b0', '#0078bf', '#ffe800'] },
  teletext:  { name: 'Teletext',     colors: ['#000000', '#ffffff', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'] },
  mondrian:  { name: 'De Stijl',     colors: ['#111111', '#f2eee3', '#d0281e', '#f2eee3', '#f4c51f', '#f2eee3', '#1d4f9c'] },
  blueprint: { name: 'Blueprint',    colors: ['#f2f7ff', '#0d2b52', '#2c5d97', '#7fb0e6'] },
  thermal:   { name: 'Thermal',      colors: ['#000000', '#1b0c41', '#6a176e', '#bb3754', '#f98e09', '#fcffa4'] },
};

export const paletteRGB = (key) => PALETTES[key].colors.map(hex);

/** Curated combinations, bound to the number keys 1–9. */
export const PRESETS = [
  { key: 'original', name: 'Original', shape: 'blocks',   color: 'binary',        palette: 'paper',     cell: 8,  dither: false, density: 3 },
  { key: 'dither',   name: 'Bayer',    shape: 'blocks',   color: 'tone',          palette: 'paper',     cell: 3,  dither: true,  density: 2.2 },
  { key: 'halftone', name: 'Halftone', shape: 'halftone', color: 'tone',          palette: 'riso',      cell: 9,  dither: false, density: 2.2 },
  { key: 'terminal', name: 'Terminal', shape: 'ascii',    color: 'tone',          palette: 'amber',     cell: 11, dither: false, density: 2.4 },
  { key: 'led',      name: 'LED wall', shape: 'mosaic',   color: 'bands',         palette: 'teletext',  cell: 12, dither: false, density: 2.5 },
  { key: 'mondrian', name: 'De Stijl', shape: 'quadtree', color: 'bands',         palette: 'mondrian',  cell: 5,  dither: false, density: 1.6 },
  { key: 'dmg',      name: 'Handheld', shape: 'blocks',   color: 'bands',         palette: 'gameboy',   cell: 4,  dither: true,  density: 2.4 },
  { key: 'decomp',   name: 'Binary decomposition', shape: 'blocks', color: 'decomposition', palette: 'paper', cell: 2, dither: false, density: 3 },
  { key: 'blueprint', name: 'Blueprint', shape: 'quadtree', color: 'tone',        palette: 'blueprint', cell: 4,  dither: false, density: 2 },
];

export const CELL_SIZES = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 16, 20, 24, 32];

/** "If the whole set were as wide as the Earth, this view would be the size of…" */
const SCALES = [
  [1.2e7, 'the Earth'], [5e6, 'a continent'], [6e5, 'a country'], [3e4, 'a city'],
  [1500, 'a neighbourhood'], [100, 'a football pitch'], [12, 'a house'], [1.7, 'a person'],
  [0.18, 'a hand'], [0.024, 'a coin'], [0.003, 'an ant'], [5e-4, 'a grain of sand'],
  [7e-5, 'the width of a hair'], [8e-6, 'a red blood cell'], [1.5e-6, 'a bacterium'],
  [1e-7, 'a virus'], [2e-9, 'a strand of DNA'], [2e-10, 'an atom'],
];

export function scaleAnalogy(zoom) {
  const width = 1.27e7 / Math.max(zoom, 1e-9);
  let best = SCALES[0];
  for (const s of SCALES) if (Math.abs(Math.log(s[0] / width)) < Math.abs(Math.log(best[0] / width))) best = s;
  return best[1];
}
