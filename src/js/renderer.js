// WebGL2 renderer: a cell-resolution compute pass followed by a full-resolution
// present pass. Owns all GL state; knows nothing about input or UI.
import { REF_WIDTH } from './orbit.js';

const GLYPHS = ' .,:;-=+*#%@';

function compile(gl, type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

function program(gl, vs, fs, name) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, `${name}.vert`));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, `${name}.frag`));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
  const loc = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const key = info.name.replace(/\[0\]$/, '');
    loc[key] = gl.getUniformLocation(p, info.name);
  }
  return { p, loc };
}

function glyphAtlas(size = 48) {
  const c = document.createElement('canvas');
  c.width = size * GLYPHS.length;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = `700 ${Math.round(size * 0.92)}px ui-monospace, Menlo, Consolas, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < GLYPHS.length; i++) g.fillText(GLYPHS[i], (i + 0.5) * size, size * 0.54);
  return c;
}

export class Renderer {
  constructor(canvas, shaders) {
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    if (!gl.getExtension('EXT_color_buffer_float')) {
      throw new Error('This GPU cannot render to float textures (EXT_color_buffer_float).');
    }
    this.gl = gl;
    this.canvas = canvas;
    this.computeProg = program(gl, shaders.vert, shaders.compute, 'compute');
    this.presentProg = program(gl, shaders.vert, shaders.present, 'present');

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.refTex = this.#texture();
    this.refLen = 1;
    this.setReference(new Float32Array(REF_WIDTH * 2), 1, 1);

    this.glyphTex = this.#texture(gl.LINEAR);
    const atlas = glyphAtlas();
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, atlas);

    this.targets = new Map();
  }

  #texture(filter) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Upload a reference orbit produced by orbit.referenceOrbit(). */
  setReference(data, length, rows) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.refTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, REF_WIDTH, rows, 0, gl.RG, gl.FLOAT, data);
    this.refLen = length;
  }

  /** A named float render target with one texel per cell. */
  #cellTarget(name, cols, rows) {
    const gl = this.gl;
    let t = this.targets.get(name);
    if (!t) {
      t = { tex: this.#texture(), fbo: gl.createFramebuffer(), cols: 0, rows: 0 };
      this.targets.set(name, t);
    }
    if (t.cols !== cols || t.rows !== rows) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      t.cols = cols;
      t.rows = rows;
    }
    return t;
  }

  /**
   * Evaluate the fractal into the named cell target.
   * f: { width, height, cell, origin:[x,y], scale, rot, maxIter, degree,
   *      julia, juliaC, cx, cy, direct }
   */
  compute(name, f) {
    const gl = this.gl;
    const cols = Math.ceil((f.width - f.origin[0]) / f.cell);
    const rows = Math.ceil((f.height - f.origin[1]) / f.cell);
    const t = this.#cellTarget(name, cols, rows);
    const { p, loc } = this.computeProg;
    const intDeg = Number.isInteger(f.degree) ? f.degree : 0;
    const direct = f.direct || f.julia || intDeg === 0;
    const hiX = Math.fround(f.cx), hiY = Math.fround(f.cy);

    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, cols, rows);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.refTex);
    gl.uniform1i(loc.uRef, 0);
    gl.uniform1i(loc.uRefLen, this.refLen);
    gl.uniform1i(loc.uMode, direct ? 1 : 0);
    gl.uniform1i(loc.uMaxIter, f.maxIter);
    gl.uniform1i(loc.uDegreeI, intDeg);
    gl.uniform1f(loc.uDegree, f.degree);
    gl.uniform1i(loc.uJulia, f.julia ? 1 : 0);
    gl.uniform2f(loc.uJuliaC, f.juliaC[0], f.juliaC[1]);
    gl.uniform2f(loc.uCenterHi, hiX, hiY);
    gl.uniform2f(loc.uCenterLo, f.cx - hiX, f.cy - hiY);
    gl.uniform2f(loc.uRes, f.width, f.height);
    gl.uniform2f(loc.uOrigin, f.origin[0], f.origin[1]);
    gl.uniform1f(loc.uCell, f.cell);
    gl.uniform1i(loc.uSamples, Math.max(1, Math.min(4, Math.round(f.cell / 2))));
    gl.uniform1f(loc.uScale, f.scale);
    gl.uniform2f(loc.uRot, Math.cos(f.rot), Math.sin(f.rot));
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return t;
  }

  /**
   * Draw a cell target into a rectangle of the current framebuffer.
   * s: { shape, colorMode, dither, palette:[[r,g,b]...], phase, density, gap }
   */
  present(name, f, s, rect, fbo = null) {
    const gl = this.gl;
    const t = this.targets.get(name);
    if (!t) return;
    const { p, loc } = this.presentProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(rect.x, rect.y, rect.w, rect.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(rect.x, rect.y, rect.w, rect.h);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(loc.uCells, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.uniform1i(loc.uGlyphs, 1);
    gl.uniform1i(loc.uGlyphCount, GLYPHS.length);
    gl.uniform2f(loc.uViewOrigin, rect.x, rect.y);
    gl.uniform2f(loc.uOrigin, f.origin[0], f.origin[1]);
    gl.uniform1f(loc.uCell, f.cell);
    gl.uniform2i(loc.uGrid, t.cols, t.rows);
    gl.uniform1i(loc.uShape, s.shape);
    gl.uniform1i(loc.uColorMode, s.colorMode);
    gl.uniform1i(loc.uDither, s.dither ? 1 : 0);
    const pal = new Float32Array(24);
    s.palette.forEach((c, i) => pal.set(c, i * 3));
    gl.uniform3fv(loc.uPalette, pal);
    gl.uniform1i(loc.uPalSize, s.palette.length);
    gl.uniform1f(loc.uPhase, s.phase);
    gl.uniform1f(loc.uDensity, s.density);
    gl.uniform1f(loc.uGap, s.gap);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Render a frame offscreen and return its RGBA pixels (top row first). */
  renderOffscreen(f, s) {
    const gl = this.gl;
    const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    if (f.width > max || f.height > max) throw new Error(`Export too large for this GPU (max ${max}px).`);
    this.compute('export', f);
    const tex = this.#texture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, f.width, f.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.present('export', f, s, { x: 0, y: 0, w: f.width, h: f.height }, fbo);
    const px = new Uint8Array(f.width * f.height * 4);
    gl.readPixels(0, 0, f.width, f.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    const t = this.targets.get('export');
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
    this.targets.delete('export');
    const row = f.width * 4;
    const flipped = new Uint8ClampedArray(px.length);
    for (let y = 0; y < f.height; y++) flipped.set(px.subarray(y * row, (y + 1) * row), (f.height - 1 - y) * row);
    return flipped;
  }
}
