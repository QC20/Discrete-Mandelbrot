// Discrete Mandelbrot: application wiring. Owns the settings, the frame loop
// and the commands; delegates maths to orbit/view/flight, pixels to renderer,
// DOM to ui and input.
import { Renderer } from './renderer.js';
import { View } from './view.js';
import { flight } from './flight.js';
import { attachInput } from './input.js';
import { UI, formula } from './ui.js';
import { OrbitSynth } from './audio.js';
import { addTextChunks } from './png.js';
import { encodeState, decodeState } from './state.js';
import { LOCATIONS } from './locations.js';
import { PRESETS, PALETTES, SHAPES, COLOR_MODES, CELL_SIZES, paletteRGB, scaleAnalogy } from './style.js';
import {
  homeView, juliaHomeView, referenceOrbit, autoIterations, pointOrbit, discover,
} from './orbit.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const overlay = $('#overlay');
const octx = overlay.getContext('2d');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEEP_LIMIT = 1e13;     // float64 reference orbit precision
const DIRECT_LIMIT = 2e5;    // float32 direct iteration precision (Julia, morph)

// ------------------------------------------------------------------ settings
const initial = decodeState(location.hash);
const query = new URLSearchParams(location.search);
const kiosk = !!initial.kiosk || query.has('kiosk');      // no interface + autopilot when idle
const bare = kiosk || query.get('ui') === '0';            // no interface (clean captures)

const settings = {
  presetIndex: 0,
  style: { ...PRESETS[0] },
  degree: initial.degree ?? 4,
  morph: false,
  julia: !!initial.julia,
  juliaC: initial.juliaC ?? [0, 0],
  iterBoost: initial.iterBoost ?? 1,
  cycle: false,
  phase: 0,
  minimap: !bare && innerWidth > 720,
  ui: !bare,
  sound: false,
};
if (initial.style && SHAPES.includes(initial.style.shape) && PALETTES[initial.style.palette]) {
  Object.assign(settings.style, initial.style);
  settings.presetIndex = -1;
}

const ui = new UI($('#app'), {
  style: () => applyPreset((settings.presetIndex + 1) % PRESETS.length),
  julia: () => toggleJulia(),
  tour: () => (tour ? stopTour() : startTour()),
  discover: () => runDiscover(),
  sound: () => toggleSound(),
  save: () => saveImage(),
  share: () => copyLink(),
  help: () => ui.toggleHelp(),
});

let renderer;
try {
  const load = (f) => fetch(new URL(`../shaders/${f}`, import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(`could not load ${f} (serve the folder over http, see README)`);
    return r.text();
  });
  const [vert, compute, present] = await Promise.all(['fullscreen.vert', 'compute.frag', 'present.frag'].map(load));
  renderer = new Renderer(canvas, { vert, compute, present });
} catch (err) {
  ui.fatal(err.message);
  throw err;
}

const view = new View(settings.julia ? juliaHomeView() : homeView(settings.degree));
view.inertia = !reduceMotion;
if (initial.cx !== undefined) view.set({ cx: initial.cx, cy: initial.cy, zoom: initial.zoom ?? 1, rot: initial.rot ?? 0 });
const synth = new OrbitSynth();

// --------------------------------------------------------------- size & dpr
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = overlay.width = w;
    canvas.height = overlay.height = h;
  }
  view.setSize(w, h);
  dirty = true;
}

// ------------------------------------------------------------- frame params
const cellPx = () => Math.max(1, Math.round(settings.style.cell * dpr));
const isDirect = () => settings.julia || !Number.isInteger(settings.degree);
const maxIter = () => autoIterations(view.zoom, settings.degree, settings.iterBoost);

function updateZoomLimit() {
  view.maxLogZoom = Math.log(isDirect() ? DIRECT_LIMIT : DEEP_LIMIT);
  if (view.tlz > view.maxLogZoom) {
    // Julia sets and fractional degrees iterate in float32: back off to where that is exact.
    view.set({ ...view.snapshot(), zoom: Math.exp(view.maxLogZoom) });
    ui.toast('Zoomed out to the float32 limit (×2·10⁵) for this mode');
  }
}

function mainFrame(scale = 1) {
  const cell = cellPx() * scale;
  const mod = (a) => ((a * scale % cell) + cell) % cell - cell;
  return {
    width: canvas.width * scale,
    height: canvas.height * scale,
    cell,
    origin: [mod(view.gridShift[0]), mod(view.gridShift[1])],
    scale: view.scale / scale,
    rot: view.rot,
    cx: view.cx,
    cy: view.cy,
    maxIter: maxIter(),
    degree: settings.degree,
    julia: settings.julia,
    juliaC: settings.juliaC,
  };
}

function styleParams() {
  const s = settings.style;
  return {
    shape: SHAPES.indexOf(s.shape),
    colorMode: COLOR_MODES.indexOf(s.color),
    dither: s.dither,
    palette: paletteRGB(s.palette),
    phase: settings.phase,
    density: s.density,
    gap: 0.1,
  };
}

function minimapRect() {
  const w = Math.round(176 * dpr), h = Math.round(132 * dpr), m = Math.round(16 * dpr);
  return { x: canvas.width - w - m, y: canvas.height - h - m, w, h };
}

function minimapView() {
  const home = settings.julia ? juliaHomeView() : homeView(settings.degree);
  return { ...home, zoom: home.zoom * 0.95 };
}

// ------------------------------------------------------------------ render
let dirty = true;
let lastComputeKey = '';
let lastMiniKey = '';
let lastRefKey = '';

function ensureReference(f) {
  const key = `${f.cx},${f.cy},${f.degree},${f.maxIter}`;
  if (key === lastRefKey) return;
  const ref = referenceOrbit(f.cx, f.cy, f.degree, f.maxIter);
  renderer.setReference(ref.data, ref.length, ref.rows);
  lastRefKey = key;
}

function render() {
  const f = mainFrame();
  const key = JSON.stringify(f);
  if (key !== lastComputeKey) {
    if (!isDirect()) ensureReference(f);
    renderer.compute('main', f);
    lastComputeKey = key;
  }
  const style = styleParams();
  renderer.present('main', f, style, { x: 0, y: 0, w: canvas.width, h: canvas.height });

  if (settings.minimap && settings.ui) {
    const r = minimapRect();
    const mv = minimapView();
    const mf = {
      width: r.w, height: r.h, cell: Math.max(1, Math.round(2 * dpr)), origin: [0, 0],
      scale: 3 / (mv.zoom * r.h), rot: 0, cx: mv.cx, cy: mv.cy,
      maxIter: 160, degree: settings.degree, julia: settings.julia, juliaC: settings.juliaC, direct: true,
    };
    const mkey = JSON.stringify(mf);
    if (mkey !== lastMiniKey) { renderer.compute('mini', mf); lastMiniKey = mkey; }
    renderer.present('mini', mf, { ...style, shape: 0 }, r);
  }
  drawOverlay();
}

// --------------------------------------------------------------- overlay
let probe = null;          // { screen:[sx,sy], points, escaped }
let hoverPos = null;

function drawOverlay() {
  const W = overlay.width, H = overlay.height;
  octx.clearRect(0, 0, W, H);
  const pal = paletteRGB(settings.style.palette);
  const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(',')},${a})`;
  const toPx = ([sx, sy]) => [W / 2 + sx, H / 2 - sy];

  if (settings.minimap && settings.ui) {
    const r = minimapRect();
    const top = H - r.y - r.h;
    octx.lineWidth = Math.max(1, dpr);
    octx.strokeStyle = css(pal[0]);
    octx.strokeRect(r.x + 0.5, top + 0.5, r.w - 1, r.h - 1);
    const mv = minimapView();
    const ms = 3 / (mv.zoom * r.h);
    const map = ([re, im]) => [r.x + r.w / 2 + (re - mv.cx) / ms, top + r.h / 2 - (im - mv.cy) / ms];
    const corners = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]
      .map(([x, y]) => map(view.toComplex(x, y)));
    const size = Math.hypot(corners[0][0] - corners[2][0], corners[0][1] - corners[2][1]);
    octx.save();
    octx.beginPath();
    octx.rect(r.x, top, r.w, r.h);
    octx.clip();
    octx.strokeStyle = css(pal[pal.length > 2 ? 2 : 0]);
    octx.fillStyle = octx.strokeStyle;
    octx.lineWidth = Math.max(1.5, 1.5 * dpr);
    if (size > 6 * dpr) {
      octx.beginPath();
      corners.forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y)));
      octx.closePath();
      octx.stroke();
    } else {
      const [x, y] = map([view.cx, view.cy]);
      octx.globalAlpha = 0.6;
      octx.fillRect(r.x, y - 0.5 * dpr, r.w, dpr);
      octx.fillRect(x - 0.5 * dpr, top, dpr, r.h);
      octx.globalAlpha = 1;
      octx.fillRect(x - 2.5 * dpr, y - 2.5 * dpr, 5 * dpr, 5 * dpr);
    }
    octx.restore();
  }

  if (probe) {
    const pts = probe.points.slice(0, 400).map(([re, im]) => toPx(view.toScreen(re, im)));
    const accent = pal.length > 2 ? pal[2] : pal[0];
    octx.strokeStyle = css(accent, 0.85);
    octx.lineWidth = Math.max(1, dpr);
    octx.beginPath();
    pts.forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y)));
    octx.stroke();
    const sq = Math.max(3, 3 * dpr);
    octx.fillStyle = css(accent);
    for (const [x, y] of pts) octx.fillRect(Math.round(x - sq / 2), Math.round(y - sq / 2), sq, sq);
    const [px, py] = toPx(probe.screen);
    octx.strokeStyle = css(pal[0]);
    octx.strokeRect(px - 6 * dpr, py - 6 * dpr, 12 * dpr, 12 * dpr);
  }
}

function updateProbe() {
  if (!probe) return;
  const [re, im] = view.toComplex(...probe.screen);
  const res = settings.julia
    ? pointOrbit(re, im, settings.degree, 4000, settings.juliaC)
    : pointOrbit(re, im, settings.degree, 4000);
  probe.points = res.points;
  probe.escaped = res.escaped;
  if (settings.sound) synth.play(res.points, res.escaped);
  dirty = true;
}

// ------------------------------------------------------------------ flights
let activeFlight = null;
let tour = null;
const viewHistory = [];

function pushHistory() {
  viewHistory.push({ ...view.snapshot(), degree: settings.degree, julia: settings.julia, juliaC: settings.juliaC });
  if (viewHistory.length > 50) viewHistory.shift();
}

function flyTo(target, onArrive) {
  const from = { cx: view.cx, cy: view.cy, zoom: view.zoom, rot: view.rot };
  view.stop();
  const to = { rot: 0, ...target };
  if (reduceMotion) {
    view.set(to);
    dirty = true;
    onArrive?.();
    return;
  }
  activeFlight = { path: flight(from, to), t0: performance.now(), onArrive };
}

function cancelFlight() {
  if (!activeFlight) return;
  view.stop();
  activeFlight = null;
}

function startTour() {
  const list = Number.isInteger(settings.degree) && LOCATIONS[settings.degree] && !settings.julia
    ? LOCATIONS[settings.degree]
    : null;
  if (settings.julia) { ui.toast('The tour runs on the Mandelbrot side: press J first'); return; }
  tour = { list, index: list ? 0 : -1 };
  ui.setPressed('tour', true);
  ui.toast(list ? 'Tour: any input stops it' : 'Tour: discovering locations as it goes');
  nextTourStop();
}

function nextTourStop() {
  if (!tour) return;
  let target, name;
  if (tour.list) {
    tour.index = (tour.index + 1) % tour.list.length;
    ({ name, ...target } = tour.list[tour.index]);
  } else {
    target = discover(Math.round(settings.degree), Math.random, { aspect: canvas.width / canvas.height });
    name = 'Somewhere new';
  }
  ui.toast(name);
  flyTo(target, () => { if (tour) tour.resumeAt = performance.now() + 4500; });
}

function stopTour() {
  if (!tour) return;
  tour = null;
  cancelFlight();
  ui.setPressed('tour', false);
}

// ----------------------------------------------------------------- commands
function applyPreset(i) {
  settings.presetIndex = i;
  settings.style = { ...PRESETS[i] };
  ui.theme(paletteRGB(settings.style.palette));
  ui.toast(`${i + 1} · ${PRESETS[i].name}`);
  dirty = true;
}

function cycle(list, current, dir = 1) {
  return list[(list.indexOf(current) + dir + list.length) % list.length];
}

function setDegree(d) {
  stopTour();
  pushHistory();
  settings.degree = d;
  settings.morph = false;
  updateZoomLimit();
  ui.toast(formula(d, settings.julia, settings.juliaC));
  if (!settings.julia) flyTo(homeView(d));
  dirty = true;
}

function toggleJulia() {
  stopTour();
  if (!settings.julia) {
    if (!Number.isInteger(settings.degree)) settings.morph = false;
    const at = hoverPos || [0, 0];
    settings.juliaC = view.toComplex(...at);
    pushHistory();
    settings.mandelView = view.snapshot();
    settings.julia = true;
    view.set({ ...juliaHomeView(), zoom: 0.2 });
    updateZoomLimit();
    flyTo(juliaHomeView());
    ui.toast(`Julia set  ${formula(settings.degree, true, settings.juliaC)}`);
  } else {
    settings.julia = false;
    view.set(settings.mandelView || homeView(settings.degree));
    updateZoomLimit();
    ui.toast('Back to the Mandelbrot set');
  }
  ui.setPressed('julia', settings.julia);
  dirty = true;
}

function runDiscover() {
  stopTour();
  if (settings.julia) { ui.toast('Discover works on the Mandelbrot side: press J first'); return; }
  if (!Number.isInteger(settings.degree)) settings.degree = Math.round(settings.degree);
  settings.morph = false;
  updateZoomLimit();
  pushHistory();
  ui.toast('Discovering…');
  setTimeout(() => {
    const target = discover(settings.degree, Math.random, { aspect: canvas.width / canvas.height });
    flyTo(target, () => ui.toast(`Found ${formatDepth(target.zoom)}`));
  }, 30);
}

const formatDepth = (z) => `at ×10^${Math.log10(z).toFixed(1)}`;

async function toggleSound() {
  if (!settings.sound) {
    const ok = await synth.enable();
    settings.sound = ok;
    ui.toast(ok ? 'Sound on: hold Space (or long-press) to hear an orbit' : 'Web Audio is not available');
  } else {
    settings.sound = false;
    synth.disable();
    ui.toast('Sound off');
  }
  ui.setPressed('sound', settings.sound);
}

function shareURL() {
  const s = view.snapshot();
  return `${location.origin}${location.pathname}#${encodeState({
    ...s, degree: settings.degree, julia: settings.julia, juliaC: settings.juliaC,
    style: settings.style, iterBoost: settings.iterBoost,
  })}`;
}

async function copyLink() {
  const url = shareURL();
  try {
    await navigator.clipboard.writeText(url);
    ui.toast('Link copied');
  } catch {
    history.replaceState?.(null, '', url);
    ui.toast('Link is in the address bar');
  }
}

async function saveImage() {
  const k = Math.min(2, 8192 / canvas.width, 8192 / canvas.height);
  const scale = Math.max(1, Math.floor(k));
  const f = mainFrame(scale);
  if (!isDirect()) ensureReference(f);
  let pixels;
  try {
    pixels = renderer.renderOffscreen(f, styleParams());
  } catch (err) {
    ui.toast(err.message);
    return;
  }
  lastComputeKey = '';
  dirty = true;
  const c = document.createElement('canvas');
  c.width = f.width;
  c.height = f.height;
  c.getContext('2d').putImageData(new ImageData(pixels, f.width, f.height), 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const png = addTextChunks(new Uint8Array(await blob.arrayBuffer()), {
    Title: 'Discrete Mandelbrot',
    Software: 'Discrete Mandelbrot (github.com/QC20/Discrete-Mandelbrot)',
    Description: `${formula(settings.degree, settings.julia, settings.juliaC)} at ${view.cx}, ${view.cy}, zoom ${view.zoom.toExponential(4)}`,
    Source: shareURL(),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  a.download = `discrete-mandelbrot_${settings.style.key || 'custom'}_${Math.log10(view.zoom).toFixed(1)}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  ui.toast(`Saved ${f.width}×${f.height} PNG`);
}

function setUI(on) {
  settings.ui = on;
  ui.setVisible(on);
  dirty = true;
}

function command(key, e) {
  const s = settings.style;
  const tweak = (msg) => { settings.presetIndex = -1; settings.style.key = 'custom'; ui.toast(msg); dirty = true; };
  if (/^[1-9]$/.test(key)) { applyPreset(Number(key) - 1); return true; }
  switch (key) {
    case 'v': case 'V': s.shape = cycle(SHAPES, s.shape, key === 'V' ? -1 : 1); tweak(`Renderer: ${s.shape}`); return true;
    case 'p': case 'P': {
      s.palette = cycle(Object.keys(PALETTES), s.palette, key === 'P' ? -1 : 1);
      ui.theme(paletteRGB(s.palette));
      tweak(`Palette: ${PALETTES[s.palette].name}`);
      return true;
    }
    case 'b': case 'B': s.color = cycle(COLOR_MODES, s.color, key === 'B' ? -1 : 1); tweak(`Colouring: ${s.color}`); return true;
    case 'd': case 'D': s.dither = !s.dither; tweak(`Dithering ${s.dither ? 'on' : 'off'}`); return true;
    case '[': s.cell = cycle(CELL_SIZES, CELL_SIZES.includes(s.cell) ? s.cell : 8, -1); tweak(`Cell ${s.cell}px`); return true;
    case ']': s.cell = cycle(CELL_SIZES, CELL_SIZES.includes(s.cell) ? s.cell : 8, 1); tweak(`Cell ${s.cell}px`); return true;
    case 'c': case 'C': settings.cycle = !settings.cycle; ui.toast(`Colour cycling ${settings.cycle ? 'on' : 'off'}`); return true;
    case 'k': case 'K': setDegree(Math.max(2, Math.round(settings.degree) - 1)); return true;
    case 'l': case 'L': setDegree(Math.min(8, Math.round(settings.degree) + 1)); return true;
    case 'm': case 'M':
      settings.morph = !settings.morph;
      if (!settings.morph) settings.degree = Math.round(settings.degree);
      else settings.morphT = Math.acos(Math.max(-1, Math.min(1, (4 - settings.degree) / 2)));
      updateZoomLimit();
      ui.toast(settings.morph ? 'Morphing the degree (M to stop)' : formula(settings.degree, settings.julia, settings.juliaC));
      dirty = true;
      return true;
    case 'j': case 'J': toggleJulia(); return true;
    case 't': case 'T': tour ? stopTour() : startTour(); return true;
    case 'x': case 'X': runDiscover(); return true;
    case 'a': case 'A': toggleSound(); return true;
    case 'i': settings.iterBoost = Math.min(8, settings.iterBoost * 1.5); ui.toast(`Detail ×${settings.iterBoost.toFixed(2)}`); dirty = true; return true;
    case 'I': settings.iterBoost = Math.max(0.25, settings.iterBoost / 1.5); ui.toast(`Detail ×${settings.iterBoost.toFixed(2)}`); dirty = true; return true;
    case 'r': case 'R': case 'Home': stopTour(); pushHistory(); flyTo(settings.julia ? juliaHomeView() : homeView(settings.degree)); return true;
    case 'Backspace': {
      stopTour();
      const prev = viewHistory.pop();
      if (!prev) { ui.toast('No earlier view'); return true; }
      if (prev.julia !== settings.julia || prev.degree !== settings.degree) {
        Object.assign(settings, { julia: prev.julia, juliaC: prev.juliaC, degree: prev.degree, morph: false });
        ui.setPressed('julia', settings.julia);
        view.set(prev);
        updateZoomLimit();
      } else flyTo(prev);
      dirty = true;
      return true;
    }
    case 's': saveImage(); return true;
    case 'S': copyLink(); return true;
    case 'f': case 'F':
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else document.exitFullscreen?.();
      return true;
    case 'n': case 'N': settings.minimap = !settings.minimap; dirty = true; return true;
    case 'h': case 'H': setUI(!settings.ui); return true;
    case '?': case '/': ui.toggleHelp(); return true;
    case 'Escape': stopTour(); cancelFlight(); return true;
    default: return false;
  }
}

// -------------------------------------------------------------------- input
let idleTime = 0;
attachInput(canvas, view, {
  dpr: () => dpr,
  // 'navigate' input takes the camera back from tours and flights;
  // other keys (styles, sound, help…) only reset the idle timer.
  userActive(kind = 'navigate') {
    idleTime = 0;
    if (kind === 'navigate') {
      if (tour) stopTour();
      cancelFlight();
    }
    ui.dismissTitle();
    dirty = true;
  },
  hover(pos) {
    hoverPos = pos;
    if (probe && pos) { probe.screen = pos; updateProbe(); }
  },
  probe(on, pos) {
    if (on) {
      probe = { screen: pos || hoverPos || [0, 0], points: [] };
      updateProbe();
    } else if (probe) {
      probe = null;
      synth.stop();
      dirty = true;
    }
  },
  command,
});

// --------------------------------------------------------------- the loop
let last = performance.now();
let fpsFrames = 0, fpsTime = 0, fps = 0, hudTime = 0, hudPending = true;
let urlTimer = 0;

function frame(now) {
  requestAnimationFrame(frame);
  tick(now);
}

function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  let active = false;

  if (activeFlight) {
    const t = (now - activeFlight.t0) / 1000 / activeFlight.path.duration;
    view.set(activeFlight.path.at(t));
    active = true;
    if (t >= 1) {
      const cb = activeFlight.onArrive;
      activeFlight = null;
      cb?.();
    }
  } else if (view.step(dt)) {
    active = true;
  }

  if (tour && tour.resumeAt && now > tour.resumeAt && !activeFlight) {
    tour.resumeAt = 0;
    nextTourStop();
  }

  idleTime += dt;
  if (kiosk && !tour && !activeFlight && idleTime > 20) startTour();

  if (settings.morph) {
    settings.morphT = (settings.morphT || 0) + dt * 0.35;
    settings.degree = 4 - 2 * Math.cos(settings.morphT);
    active = true;
  }
  if (settings.cycle && !reduceMotion) {
    settings.phase += dt * 0.5;
    active = true;
  }
  if (active && probe) updateProbe();

  if (active || dirty) {
    render();
    dirty = false;
    fpsFrames++;
    hudPending = true;
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => history.replaceState(null, '', `#${new URL(shareURL()).hash.slice(1)}`), 500);
  }

  fpsTime += dt;
  if (fpsTime > 0.5) { fps = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0; }
  hudTime += dt;
  if (settings.ui && hudTime > 0.12 && (hudPending || hudTime > 1)) {
    hudTime = 0;
    hudPending = false;
    ui.hud({
      cx: view.cx, cy: view.cy, zoom: view.zoom, maxIter: maxIter(), fps,
      degree: settings.degree, julia: settings.julia, juliaC: settings.juliaC,
      analogy: scaleAnalogy(view.zoom),
      mode: isDirect() ? 'direct f32' : 'perturbation f64',
    });
  }
}

window.addEventListener('resize', resize);
window.addEventListener('hashchange', () => {
  const s = decodeState(location.hash);
  if (s.cx === undefined) return;
  if (Math.abs(s.cx - view.cx) < 1e-15 && Math.abs(s.cy - view.cy) < 1e-15) return;
  if (s.degree !== undefined) settings.degree = s.degree;
  settings.julia = !!s.julia;
  if (s.juliaC) settings.juliaC = s.juliaC;
  updateZoomLimit();
  flyTo({ cx: s.cx, cy: s.cy, zoom: s.zoom ?? 1, rot: s.rot ?? 0 });
});

updateZoomLimit();
ui.theme(paletteRGB(settings.style.palette));
ui.setVisible(settings.ui);
ui.setPressed('julia', settings.julia);
resize();

// Opening move: the set resolves out of a single block.
if (initial.cx === undefined && !reduceMotion) {
  const home = view.snapshot();
  view.set({ ...home, zoom: home.zoom * 0.08 });
  flyTo(home);
}
requestAnimationFrame(frame);
// Debug handle for the console and for automated browser tests.
window.__dm = { view, settings, command, step: () => tick(performance.now()) };
