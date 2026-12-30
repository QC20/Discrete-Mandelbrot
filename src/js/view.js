// Camera for the complex plane. Pure state + maths, no DOM, testable in Node.
//
// Conventions
//  - Screen offsets (sx, sy) are device pixels from the canvas centre, y up.
//  - zoom = 1 shows a half-height of 1.5 complex units (the original framing).
//  - Zoom and rotation ease toward targets around an *anchor*: the complex point
//    under the anchor stays pinned to the screen while easing, so zooming always
//    happens "at the cursor". Panning is applied immediately (1:1 grab feel)
//    and continues with momentum when released.

export class View {
  constructor(home) {
    this.width = 1;
    this.height = 1;
    this.minLogZoom = Math.log(0.35);
    this.maxLogZoom = Math.log(1e13);
    this.anchor = [0, 0];
    this.velocity = [0, 0];
    this.keyPan = [0, 0];
    this.gridShift = [0, 0];
    this.inertia = true;
    this.set(home);
  }

  setSize(w, h) {
    this.width = w;
    this.height = h;
  }

  /** Jump to a view, cancelling any easing. */
  set({ cx, cy, zoom, rot = 0 }) {
    this.cx = cx;
    this.cy = cy;
    this.lz = this.tlz = this.#clampLz(Math.log(zoom));
    this.rot = this.trot = rot;
    this.velocity = [0, 0];
  }

  get zoom() { return Math.exp(this.lz); }
  get targetZoom() { return Math.exp(this.tlz); }

  /** Complex units per device pixel. */
  get scale() { return 3 / (Math.exp(this.lz) * this.height); }

  snapshot() {
    return { cx: this.cx, cy: this.cy, zoom: Math.exp(this.tlz), rot: this.trot };
  }

  #clampLz(lz) { return Math.min(this.maxLogZoom, Math.max(this.minLogZoom, lz)); }

  #rotate(x, y, a = this.rot) {
    const c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  }

  /** Complex coordinate at a screen offset. */
  toComplex(sx, sy) {
    const [ox, oy] = this.#rotate(sx * this.scale, sy * this.scale);
    return [this.cx + ox, this.cy + oy];
  }

  /** Screen offset of a complex coordinate. */
  toScreen(re, im) {
    const [x, y] = this.#rotate(re - this.cx, im - this.cy, -this.rot);
    return [x / this.scale, y / this.scale];
  }

  /** Move the content by (dx, dy) device pixels, as if dragged. */
  pan(dx, dy) {
    const [ox, oy] = this.#rotate(dx * this.scale, dy * this.scale);
    this.cx -= ox;
    this.cy -= oy;
    this.gridShift[0] += dx;
    this.gridShift[1] += dy;
  }

  /** Pin the complex point at (sx, sy) for the next zoom/rotate easing. */
  setAnchor(sx, sy) {
    this.anchor = [sx, sy];
  }

  zoomAt(sx, sy, factor, immediate = false) {
    this.setAnchor(sx, sy);
    this.tlz = this.#clampLz(this.tlz + Math.log(factor));
    if (immediate) this.#applyAnchored(this.tlz, this.rot);
  }

  rotateAt(sx, sy, angle, immediate = false) {
    this.setAnchor(sx, sy);
    this.trot += angle;
    if (immediate) this.#applyAnchored(this.lz, this.trot);
  }

  setRotation(angle) {
    this.setAnchor(0, 0);
    // take the short way round
    const d = Math.atan2(Math.sin(angle - this.trot), Math.cos(angle - this.trot));
    this.trot += d;
  }

  fling(vx, vy) {
    if (this.inertia) this.velocity = [vx, vy];
  }

  stop() {
    this.velocity = [0, 0];
    this.tlz = this.lz;
    this.trot = this.rot;
  }

  #applyAnchored(lz, rot) {
    const [ax, ay] = this.anchor;
    const [pr, pi] = this.toComplex(ax, ay);
    this.lz = lz;
    this.rot = rot;
    const [ox, oy] = this.#rotate(ax * this.scale, ay * this.scale);
    this.cx = pr - ox;
    this.cy = pi - oy;
  }

  /** Advance easing and momentum. Returns true if anything moved. */
  step(dt) {
    let moved = false;
    if (this.keyPan[0] || this.keyPan[1]) {
      const speed = this.height * 0.9 * dt;
      this.pan(-this.keyPan[0] * speed, -this.keyPan[1] * speed);
      moved = true;
    }
    const [vx, vy] = this.velocity;
    if (vx || vy) {
      this.pan(vx * dt, vy * dt);
      const decay = Math.exp(-dt * 4.5);
      this.velocity = [vx * decay, vy * decay];
      if (Math.hypot(vx, vy) < 8) this.velocity = [0, 0];
      moved = true;
    }
    const dl = this.tlz - this.lz;
    const dr = this.trot - this.rot;
    if (Math.abs(dl) > 1e-4 || Math.abs(dr) > 1e-5) {
      const k = 1 - Math.exp(-dt * 11);
      const near = Math.abs(dl) < 2e-3 && Math.abs(dr) < 1e-4;
      this.#applyAnchored(near ? this.tlz : this.lz + dl * k, near ? this.trot : this.rot + dr * k);
      moved = true;
    } else if (dl || dr) {
      this.#applyAnchored(this.tlz, this.trot);
    }
    return moved;
  }
}
