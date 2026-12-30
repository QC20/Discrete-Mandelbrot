# Changelog

## 2.0.0

A rewrite: vanilla WebGL2 and ES modules, no p5.js, no build step.

### Rendering
- Two-pass renderer: fractal computed once per cell, then drawn by a separate present pass.
- Deep zoom to about 10¹³ via float64 reference orbit + float32 perturbation with rebasing, for any integer degree. The old double-float centre collapsed to float32 inside the loop and pixelated near 10⁵.
- Five cell renderers: blocks, mosaic, halftone, ASCII, quadtree.
- Four colourings (binary, bands, tone ramp, binary decomposition), 11 palettes, Bayer dithering per cell, colour cycling.
- Nine presets on keys 1–9; *Original* reproduces the v1 look.
- Degrees 2–8 (`K`/`L`), continuous degree morph (`M`), Julia sets (`J`).

### Interaction
- Zoom anchored at the cursor or pinch centre, 1:1 drag with momentum, rotation about the gesture centre, double-click zoom, Safari trackpad gestures.
- van Wijk–Nuij flights for tour (`T`), discover (`X`), reset (`R`) and history (`Backspace`).
- Orbit probe (`Space`, long-press) with optional orbit sonification (`A`).
- Minimap, HUD with scale analogy, help dialog, toolbar for touch.
- Shareable URL state; PNG export at 2× with the share link embedded as metadata.
- `?kiosk` installation mode; `?ui=0` for clean captures; `prefers-reduced-motion` respected.

### Project
- Unit tests (`npm test`): perturbation accuracy against float64, camera invariants, flight paths, URL round-trip, PNG chunks.
- Tools: location search, automated screenshots.
- README rewritten; research survey in `docs/RESEARCH.md`.

## 1.x

p5.js sketch: z⁴ + c in a fragment shader, 8 px blocks with 2×2 majority vote, pan, zoom and rotate.
