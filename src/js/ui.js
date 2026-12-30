// DOM interface: title, HUD, toolbar, help dialog and toasts. Deliberately
// typographic and quiet so the image stays the protagonist; themed from the
// active palette so it always belongs to the picture.

const SUP = { 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸' };

export function formula(degree, julia, juliaC) {
  const d = Number.isInteger(degree) ? `z${SUP[degree]}` : `z^${degree.toFixed(2)}`;
  if (!julia) return `${d} + c`;
  const [a, b] = juliaC;
  return `${d} + (${a.toFixed(5)} ${b < 0 ? '−' : '+'} ${Math.abs(b).toFixed(5)}i)`;
}

const fmt = (v) => (v < 0 ? '−' : '\u2007') + Math.abs(v).toFixed(15);

export function formatZoom(z) {
  if (z < 1000) return `×${z < 10 ? z.toFixed(2) : Math.round(z)}`;
  const e = Math.floor(Math.log10(z));
  return `×${(z / 10 ** e).toFixed(2)}·10${String(e).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')}`;
}

const HELP = [
  ['Navigate', [
    ['Drag', 'pan (release to fling)'],
    ['Wheel · pinch', 'zoom at the cursor'],
    ['Double-click', 'zoom in ×3 (Shift: out)'],
    ['Two fingers · Shift+wheel', 'rotate'],
    ['← → ↑ ↓', 'pan'],
    ['+ −', 'zoom'],
    ['Q E · , .', 'rotate, 0 resets rotation'],
    ['R', 'return home'],
    ['Backspace', 'previous view'],
  ]],
  ['Explore', [
    ['Space · long-press', 'probe the orbit under the cursor'],
    ['A', 'sound: hear the orbit as a waveform'],
    ['J', 'Julia set of the point under the cursor'],
    ['K L', 'lower / raise the degree'],
    ['M', 'morph the degree continuously'],
    ['T', 'tour curated locations'],
    ['X', 'discover somewhere new'],
    ['I · Shift+I', 'more / less detail'],
  ]],
  ['Look', [
    ['1 – 9', 'style presets'],
    ['V', 'renderer: blocks, mosaic, halftone, ASCII, quadtree'],
    ['P', 'palette'],
    ['B', 'colouring: binary, bands, tone, decomposition'],
    ['D', 'ordered dithering'],
    ['C', 'colour cycling'],
    ['[ ]', 'cell size'],
  ]],
  ['Share', [
    ['S', 'save a 2× PNG (location embedded)'],
    ['Shift+S', 'copy a link to this view'],
    ['F', 'fullscreen'],
    ['N', 'minimap'],
    ['H', 'hide the interface'],
  ]],
];

export class UI {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    this.hudEl = root.querySelector('#hud');
    this.titleEl = root.querySelector('#title');
    this.toastEl = root.querySelector('#toast');
    this.help = root.querySelector('#help');
    this.#buildHelp();
    this.#buildToolbar();
    this.toastTimer = 0;
  }

  #buildHelp() {
    const body = this.help.querySelector('.help-body');
    for (const [title, rows] of HELP) {
      const sec = document.createElement('section');
      const h = document.createElement('h3');
      h.textContent = title;
      sec.append(h);
      const dl = document.createElement('dl');
      for (const [k, v] of rows) {
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        dl.append(dt, dd);
      }
      sec.append(dl);
      body.append(sec);
    }
    this.help.querySelector('.help-close').addEventListener('click', () => this.help.close());
    this.help.addEventListener('click', (e) => { if (e.target === this.help) this.help.close(); });
  }

  #buildToolbar() {
    const bar = this.root.querySelector('#toolbar');
    const items = [
      ['style', 'Style', 'Next style preset (1–9)'],
      ['julia', 'Julia', 'Julia set of the point under the cursor (J)'],
      ['tour', 'Tour', 'Tour curated locations (T)'],
      ['discover', 'Discover', 'Fly somewhere new (X)'],
      ['sound', 'Sound', 'Hear orbits while probing (A)'],
      ['save', 'Save', 'Save a PNG (S)'],
      ['share', 'Link', 'Copy a link to this view (Shift+S)'],
      ['help', '?', 'Controls (?)'],
    ];
    this.buttons = {};
    for (const [id, label, title] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', () => this.actions[id]());
      bar.append(b);
      this.buttons[id] = b;
    }
  }

  setPressed(id, on) {
    this.buttons[id]?.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  toggleHelp() {
    if (this.help.open) this.help.close();
    else this.help.showModal();
  }

  setVisible(on) {
    this.root.classList.toggle('ui-hidden', !on);
  }

  dismissTitle() {
    this.titleEl.classList.add('quiet');
  }

  theme(palette) {
    const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;
    document.documentElement.style.setProperty('--ink', css(palette[0]));
    document.documentElement.style.setProperty('--paper', css(palette[1]));
  }

  hud({ cx, cy, zoom, maxIter, fps, degree, julia, juliaC, analogy, mode }) {
    this.hudEl.innerHTML = '';
    const lines = [
      `${formula(degree, julia, juliaC)}   ${mode}`,
      `re ${fmt(cx)}`,
      `im ${fmt(cy)}`,
      `${formatZoom(zoom)}  ·  ${maxIter} iter  ·  ${fps} fps`,
      `Earth-sized set: this view ≈ ${analogy}`,
    ];
    for (const l of lines) {
      const div = document.createElement('div');
      div.textContent = l;
      this.hudEl.append(div);
    }
  }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1800);
  }

  fatal(msg) {
    const el = document.createElement('div');
    el.className = 'fatal';
    el.textContent = `Discrete Mandelbrot could not start: ${msg}`;
    document.body.append(el);
  }
}
