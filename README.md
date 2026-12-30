# Discrete Mandelbrot

<p align="center">
  <img src="src/assets/screenshots/decomp.png" alt="A mini copy of the z⁴ + c set rendered with binary decomposition: black and white stripes radiating from the set" width="49%">
  <img src="src/assets/screenshots/mondrian.png" alt="The same location rendered as a quadtree in red, yellow, blue and black lines" width="49%">
</p>

A real-time explorer of the Multibrot set **z⁴ + c**, rendered as a discrete image. Every part of the picture is quantised:

- **Space**: the plane is computed on a grid of cells, not pixels.
- **Colour**: small hardware-style palettes and ordered dithering.
- **Form**: each cell is drawn as a block, tile, halftone dot, ASCII glyph or quadtree leaf.

Underneath the blocky surface the maths is exact enough to zoom 10¹³ times. You can hear an orbit, watch the formula morph between degrees, and share any view as a link.

No build step and no dependencies: plain ES modules and WebGL2.

## Run it

```bash
git clone https://github.com/QC20/Discrete-Mandelbrot.git
cd Discrete-Mandelbrot
npm start            # or: python3 -m http.server 8000
```

Open <http://localhost:8000>. A local server is needed because the shaders are loaded with `fetch`. Requires a browser with WebGL2 and float render targets: any current Chrome, Edge, Firefox or Safari.

## Gallery

| | |
|---|---|
| ![Original](src/assets/screenshots/original.png) **1 · Original**: the first version's look, 8 px blocks, majority vote per block | ![Bayer](src/assets/screenshots/dither.png) **2 · Bayer**: 1-bit tone ramp with 4×4 ordered dithering |
| ![Halftone](src/assets/screenshots/halftone.png) **3 · Halftone**: one ink dot per cell, area ∝ tone, Risograph ink | ![Terminal](src/assets/screenshots/terminal.png) **4 · Terminal**: one glyph per cell on an amber CRT |
| ![LED wall](src/assets/screenshots/led.png) **5 · LED wall**: grouted tiles, Teletext palette | ![De Stijl](src/assets/screenshots/mondrian.png) **6 · De Stijl**: uniform regions merge into a quadtree (Mariani–Silver) |
| ![Handheld](src/assets/screenshots/dmg.png) **7 · Handheld**: four greens, dithered bands | ![Decomposition](src/assets/screenshots/decomp.png) **8 · Binary decomposition**: the sign of Im z at escape |
| ![Blueprint](src/assets/screenshots/blueprint.png) **9 · Blueprint**: quadtree on a tone ramp | ![Deep zoom](src/assets/screenshots/deep.png) **×1.2·10⁸**: perturbation keeps deep views sharp |

## Controls

Press <kbd>?</kbd> in the app for the full list. The toolbar covers the main actions on touch screens.

| Navigate | | Explore | |
|---|---|---|---|
| Drag | pan, release to fling | <kbd>Space</kbd> / long-press | probe the orbit under the cursor |
| Wheel, pinch | zoom at the cursor | <kbd>A</kbd> | hear the orbit as a waveform |
| Double-click | zoom ×3 (<kbd>Shift</kbd>: out) | <kbd>J</kbd> | Julia set of the point under the cursor |
| Two fingers, <kbd>Shift</kbd>+wheel | rotate | <kbd>K</kbd> <kbd>L</kbd> | lower / raise the degree (2–8) |
| <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> | pan | <kbd>M</kbd> | morph the degree continuously |
| <kbd>+</kbd> <kbd>−</kbd> | zoom | <kbd>T</kbd> | tour curated locations |
| <kbd>Q</kbd> <kbd>E</kbd> or <kbd>,</kbd> <kbd>.</kbd> | rotate (<kbd>0</kbd> resets) | <kbd>X</kbd> | discover somewhere new |
| <kbd>R</kbd> | return home | <kbd>I</kbd> / <kbd>Shift</kbd>+<kbd>I</kbd> | more / less detail |
| <kbd>Backspace</kbd> | previous view | | |

| Look | | Share | |
|---|---|---|---|
| <kbd>1</kbd>–<kbd>9</kbd> | style presets | <kbd>S</kbd> | save a 2× PNG with the location embedded |
| <kbd>V</kbd> | renderer | <kbd>Shift</kbd>+<kbd>S</kbd> | copy a link to this view |
| <kbd>P</kbd> | palette | <kbd>F</kbd> | fullscreen |
| <kbd>B</kbd> | colouring mode | <kbd>N</kbd> | minimap |
| <kbd>D</kbd> | ordered dithering | <kbd>H</kbd> | hide the interface |
| <kbd>C</kbd> | colour cycling | | |
| <kbd>[</kbd> <kbd>]</kbd> | cell size | | |

### URL parameters

Every view lives in the hash and updates as you move, e.g.
`#x=-0.75384&y=-0.43492&z=3.44&d=4&s=blocks_tone_paper_3_1_1.6`. Here `z` is log₁₀ of the zoom and `s` is `shape_colour_palette_cell_dither_density`.

- `?kiosk` hides the interface and starts touring by itself after 20 s without input. It is meant for exhibitions and second screens.
- `?ui=0` hides the interface only, for clean captures.

## How it works

```
input.js ──► view.js (camera: anchored easing, momentum)      flight.js (van Wijk–Nuij)
                │                                                   │
                ▼                                                   ▼
main.js ── orbit.js: float64 reference orbit ──► renderer.js ──► compute.frag  (1 texel per cell)
   │                                                        └──► present.frag  (cells → image)
   └── ui.js · audio.js · state.js (URL) · png.js (tEXt metadata) · style.js · locations.js
```

**Two passes.** `compute.frag` evaluates the fractal once per cell, super-sampling each cell with up to 4×4 points. It stores three values per cell: the fraction of samples inside the set, the mean smooth escape time, and the binary-decomposition bit. `present.frag` then draws the cells. Changing style, palette or colour cycling never recomputes the fractal, and with 8 px cells the expensive pass runs on 1/64 of the pixels.

**Deep zoom by perturbation.** The CPU computes one reference orbit at the view centre in float64. The GPU iterates only each pixel's small offset from that orbit in float32. For any integer degree the offset obeys

  δₙ₊₁ = δₙ · Σₖ₌₀^{d−1} zₙᵏ Zₙ^{d−1−k} + δc,  with zₙ = Zₙ + δₙ,

which is exact algebra evaluated with Horner's rule, so there is no cancellation between large terms. Glitches are avoided by *rebasing*: when the full orbit comes closer to the critical point than the offset is, the pixel restarts from the start of the reference. No glitch detection or second reference is needed. `tests/perturbation.test.mjs` checks this float32 path against float64 iteration down to 10¹¹. Plain float32 fails the same test with a 53 % median error.

**Discrete by construction.** Bands use log-scaled smooth escape time, so they stay a similar width at every depth. The Bayer matrix is indexed by cell, not pixel, so dithering is part of the grid. The cell grid moves with the content when you pan, like sliding a mosaic, instead of shimmering under it.

**The quadtree renderer** is the Mariani–Silver subdivision used as an aesthetic. From 16×16-cell blocks down to single cells, a block is kept whole if the corners, edge midpoints and centre all share one colour, and each block draws its left and bottom edge. Like the original algorithm, it can occasionally merge over a feature smaller than its sampling.

**Sound.** Holding <kbd>Space</kbd> computes the orbit of the point under the cursor and, with sound on, plays it directly as a stereo waveform (left = Re z, right = Im z). Periodic orbits inside the set become pitched tones, chaotic orbits near the edge become noise, and escaping orbits are a click.

**Discover and tour.** *Discover* descends from the whole set. At each step it scores 14 random sub-views by the Shannon entropy of their escape bands, multiplied by spatial coherence so it prefers structure over static, and flies to the best one. The tour visits places found offline the same way and by Newton's method on component nuclei (`tools/find-locations.mjs`). Flights follow the van Wijk–Nuij optimal zoom-and-pan path, which rises and descends in an arc, with eased ends.

## Development

```bash
npm test                         # 26 unit tests: perturbation accuracy, camera, flights, URL, PNG metadata
node tools/find-locations.mjs 4  # search for tour locations for a given degree
node tools/screenshots.mjs       # regenerate the gallery (needs Chrome and a local server on :8123)
```

```
index.html
src/
  js/        main · renderer · view · flight · orbit · input · ui · audio · state · png · style · locations
  shaders/   fullscreen.vert · compute.frag · present.frag
  styles/    style.css
  assets/    favicon.svg · screenshots/
tests/       node:test suites (no dependencies)
tools/       location search and screenshot generation
docs/        RESEARCH.md: the survey of related projects behind this design
```

## Limits

- Deep zoom works for integer degrees on the Mandelbrot side, down to about 10¹³, where float64 runs out. Julia sets and fractional degrees (morph) use direct float32 and stop at about 2·10⁵.
- Iteration counts grow automatically with depth. Raise them with <kbd>I</kbd> if minis look hollow.
- Very large exports are limited by the GPU's maximum render-buffer size.

## Credits and inspiration

The design draws on XaoS (autopilot, real-time zooming), Fractint (colour cycling, orbits, sound), CodeParade's Fractal Sound Explorer (orbit sonification), Kalles Fraktaler and mandelbrot.site (perturbation, shareable links, PNG metadata), Mandelbrot Maps (Mandelbrot–Julia pairing), Inigo Quilez (smooth iteration count), Lucas Pope and Surma's *Ditherpunk* (1-bit dithering), Acerola's ASCII shader, Michael Fogleman's *Quads*, and van Wijk & Nuij's *Smooth and efficient zooming and panning*. See [docs/RESEARCH.md](docs/RESEARCH.md) for what was taken from each.

MIT licensed. See [LICENSE](LICENSE).
