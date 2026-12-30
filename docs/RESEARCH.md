# Research: what related projects do, and what this one takes from them

A survey of fractal explorers, discrete-rendering techniques and navigation
research, carried out in December 2026 before the v2 rewrite. For each source:
what it does well, what was adopted here, and what was left out and why.

## Fractal explorers

### XaoS (real-time fractal zoomer)
- **Does well:** smooth real-time zooming; an *autopilot* that steers itself
  toward visually interesting regions (much of the official gallery was found
  this way); colour cycling and random palettes; post-filters (emboss, motion
  blur, edge detection, pixelisation); Mandelbrot ⇄ Julia switching; built-in
  animated tutorials. It has had a browser build since v4.3 (2023).
- **Adopted:** *Discover* (`X`) is an autopilot. It descends from the whole set,
  scoring candidate sub-views with an entropy × coherence measure
  (`orbit.js → scoreView`). The tour and `?kiosk` mode carry the autopilot idea
  into installations. Mandelbrot ⇄ Julia switching is on `J`.
- **Left out:** XaoS's dozens of formulas. Here the identity is the z⁴ family,
  so variation comes from the degree (2–8, and morphing) rather than unrelated
  formulas.

### Fractint (DOS, 1988 onward) and its fork Iterated Dynamics
- **Does well:** pixels are palette indices, so *colour cycling* rotates the
  palette and animates a finished image at no cost. It can show orbits. It
  played orbit values through the PC speaker (`sound=x|y|z`).
- **Adopted:** palette-indexed rendering is the core of `present.frag`: each
  cell resolves to a palette index, and `C` cycles the bands by shifting a phase
  uniform without recomputing anything. The orbit probe (`Space`) and orbit
  sound (`A`) also come from here.

### CodeParade, *Fractal Sound Explorer*
- **Does well:** click or drag to hear the orbit of a point as an audio
  waveform. It turns fractals into instruments, with Julia sets on `J`. MIT
  licensed.
- **Adopted:** `audio.js` plays the orbit as a stereo buffer (Re z left,
  Im z right) with the transient skipped so periodic orbits loop cleanly. The
  pitch of a periodic orbit follows its period. Touch users get it by
  long-press.
- **Changed:** sound is opt-in (`A`) and respects the autoplay policy. The
  probe also draws the orbit as discrete squares, so you see what you hear.

### Kalles Fraktaler, mandelbrot.site, deep-fractal, Mandelbrot Maps
- **Do well:** *perturbation theory* for deep zoom: one high-precision
  reference orbit, with every pixel iterating only its small delta. KF adds
  series approximation. mandelbrot.site generates shareable URLs, exports
  high-resolution PNGs *with the view parameters embedded*, and supports
  adjustable exponents (Multibrots). Mandelbrot Maps pairs the Mandelbrot set
  with the Julia set of a chosen point and adds perturbation-based deep zoom.
- **Adopted:**
  - Perturbation with **rebasing**: when |Z + δ| < |δ|, or the reference runs
    out, restart from the reference's first iterate. This avoids glitches
    instead of detecting them, and needs one reference for a single critical
    point.
  - A derivation valid for **any integer degree** via Horner's rule on
    Σ zᵏ Z^{d−1−k}.
  - Full-precision URLs (`state.js`).
  - PNG export with `tEXt` metadata holding the share link (`png.js`).
- **Left out:** series approximation (the extra speed is not needed at these
  iteration counts) and arbitrary precision beyond float64. The precision limit
  is about 10¹³, which is stated in the UI clamp and the README.

## Discrete rendering

### Ordered dithering (Bayer), *Return of the Obra Dinn*, Surma's *Ditherpunk*
- **Does well:** 1-bit imagery with a strong graphic identity. Bayer matrices
  are a single comparison per pixel with no neighbour dependencies, so they
  suit shaders. Obra Dinn's exact method is debated (Bayer versus a blue-noise
  variant), but its look is the reference for the genre.
- **Adopted:** the *Bayer* and *Handheld* presets. The Bayer threshold is
  indexed by **cell**, not pixel, so the dither is part of the discrete grid.
  The tone ramp never reaches pure ink, so the set always remains the one solid
  shape.

### ASCII shaders (Acerola and successors), halftone shaders
- **Do well:** one glyph per grid cell chosen by brightness, from a glyph atlas.
  Acerola's 2024 follow-up layers edge-oriented glyphs. Halftone maps tone to
  dot area.
- **Adopted:** the glyph atlas is generated at runtime from the system monospace
  font (`renderer.js → glyphAtlas`), and density comes from the cell's tone.
  Halftone dot *area* is proportional to ink. In tone mode the ink amount is
  continuous, not taken from palette luminance, which fixed full-or-empty dots
  with non-monotonic palettes such as Risograph.
- **Left out:** edge-aware glyph orientation. It would need a gradient pass;
  it is listed in the roadmap.

### Mariani–Silver subdivision and Michael Fogleman's *Quads*
- **Do well:** Mariani–Silver speeds up escape-time rendering by filling
  rectangles whose borders are uniform. Since the set is connected, a uniform
  border usually means a uniform interior. Fogleman's *Quads* turns quadtree
  subdivision into an art form.
- **Adopted:** the *quadtree* renderer applies the Mariani–Silver border test to
  the cell grid and draws the tree. It is the *De Stijl* and *Blueprint*
  presets. Its known failure mode is shared with the algorithm: a feature
  smaller than the border sampling can be merged away.

### Smooth colouring and distance estimation (Inigo Quilez)
- **Does well:** the smooth iteration count n + 1 − log(log|z|)/log d removes
  banding, and needs a large escape radius. Distance estimation gives alias-free
  boundaries.
- **Adopted:** smooth escape time with bailout radius 100, and log-scaled bands
  so band width stays stable from ×1 to ×10¹³.
- **Left out:** distance estimation as a renderer. It would make a good
  "contour" style and is in the roadmap.

## Navigation and interaction research

### van Wijk & Nuij, *Smooth and efficient zooming and panning* (InfoVis 2003)
- An analytic optimal path in (u, w) space. Long trips zoom out and back in,
  which keeps perceived velocity constant. It is the basis of `d3.interpolateZoom`
  and Mapbox `flyTo`.
- **Adopted:** `flight.js` for tours, Discover, history and reset.
- **Changed:** Reach & North note that the raw path starts and stops with a
  velocity jump, so the parameter is eased with smoothstep. Any input interrupts
  a flight immediately, which addresses their interruptibility concern.

### Direct-manipulation conventions (maps, image viewers)
- **Adopted:**
  - Zoom anchored at the cursor or pinch centroid. The camera eases around a
    pinned complex point, and the tests assert that the point never moves.
  - 1:1 drag with momentum.
  - Rotation about the gesture centre.
  - Double-click zoom.
  - Pointer Events for mouse, pen and touch, plus Safari trackpad gestures.
- A **minimap** answers "where am I?" in deep zooms. When the view becomes
  smaller than a few pixels in the minimap it turns into a crosshair.
- A **scale analogy** ("Earth-sized set: this view ≈ a bacterium") makes 10¹³
  graspable. The idea comes from *Powers of Ten*.

## Immersive and installation work

AlloSphere's *Fractal* (UCSB, shown at TED 2024) and Julius Horsthuis's
ARTECHOUSE exhibitions show audiences taking to fractals at architectural scale
with sound. The search found no well-known installation built on a *discrete*
or 1-bit treatment, or on orbit sonification. That gap is the opening this
project aims at.

- **Adopted:** `?kiosk` (no UI, idle autopilot tour), fullscreen, and render on
  demand, which stays idle when nothing moves and suits always-on screens.

## What makes this project different

Most explorers chase smooth photorealistic gradients. This one treats
quantisation as the medium. The same exact deep-zoom mathematics is shown
through five discrete renderers and eleven period palettes that can be
combined freely, and both sight and sound are tied to the orbit under your
cursor.

## Roadmap (researched, not yet built)

- Edge-oriented ASCII glyphs (Acerola 2024).
- Distance-estimation "contour" renderer (Quilez).
- Burning Ship and other formulas, kept within the discrete theme.
- Zoom-video export via `MediaRecorder` and the existing flight paths.
- Floatexp or arbitrary precision beyond 10¹³ (KF-style).
- Linked Mandelbrot | Julia split view (Mandelbrot Maps).
- Generative ambient sound driven by view entropy, beyond the orbit probe.
- A web-worker version of Discover so long searches never block a frame.

## Sources

- XaoS: <https://github.com/xaos-project/XaoS/wiki>, <https://en.wikipedia.org/wiki/XaoS>
- Fractint colour cycling and sound: <https://badvision.github.io/fractint-wasm/docs/>, <https://legalizeadulthood.github.io/iterated-dynamics>
- Fractal Sound Explorer: <https://codeparade.itch.io/fractal-sound-explorer>
- Perturbation and rebasing: <https://en.wikibooks.org/wiki/Fractals/perturbation>, <https://dirkwhoffmann.github.io/docs/Theory/Perturbation.html>, <https://costott.github.io/blog/speeding-up-fractal-rendering.html>
- Kalles Fraktaler: <https://mrob.com/pub/muency/kallesfraktaler.html>
- mandelbrot.site: <https://github.com/rosslh/Mandelbrot.site>, <https://mandelbrot.site/how-mandelbrot-site-was-built>
- deep-fractal / Mandelbrot Maps: <https://github.com/JMaio/deep-fractal>, <https://homepages.inf.ed.ac.uk/wadler/mandelbrot-maps/>
- Dithering: <https://tympanus.net/codrops/2025/06/04/building-a-real-time-dithering-shader/>, <https://www.alanzucconi.com/?p=10365>, <https://github.com/ensanmartin/godot-2d-dithering>
- ASCII shaders: <https://tympanus.net/codrops/2026/01/04/efecto-building-real-time-ascii-and-dithering-effects-with-webgl-shaders>, <https://polar.sh/emilwidlund/posts/the-secrets-behind-rendering-anything-as-ascii>
- Mariani–Silver: <https://mrob.com/pub/muency/marianisilveralgorithm.html>
- Quads: <https://www.michaelfogleman.com/projects/quads/>
- Smooth colouring: <https://iquilezles.org/articles/msetsmooth>, <https://iquilezles.org/articles/distancefractals/>
- Zooming and panning: <https://d3js.org/d3-interpolate/zoom>, <https://arxiv.org/pdf/1801.09358>
- Installations: <https://allosphere.ucsb.edu/research/fractal/>, <https://www.architectmagazine.com/design/julius-horsthius-makes-solo-debut-at-artechouse_o>
