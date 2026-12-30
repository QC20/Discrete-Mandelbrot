// Pointer, wheel, trackpad, touch and keyboard input, mapped onto the View.
// Uses Pointer Events throughout so mouse, pen and touch share one code path.

export function attachInput(canvas, view, app) {
  const pointers = new Map();     // id -> { x, y } in client px
  let gesture = null;             // two-pointer state
  let drag = null;                // one-pointer state
  let longPress = null;
  let lastHover = null;
  let safariGesture = null;

  const dpr = () => app.dpr();

  /** client px -> device px offset from canvas centre, y up */
  function toScreen(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return [
      (clientX - r.left - r.width / 2) * dpr(),
      (r.height / 2 - (clientY - r.top)) * dpr(),
    ];
  }

  function twoPointerState() {
    const [a, b] = [...pointers.values()];
    const [ax, ay] = toScreen(a.x, a.y);
    const [bx, by] = toScreen(b.x, b.y);
    return {
      cx: (ax + bx) / 2, cy: (ay + by) / 2,
      dist: Math.hypot(bx - ax, by - ay),
      angle: Math.atan2(by - ay, bx - ax),
    };
  }

  function cancelLongPress() {
    if (longPress) clearTimeout(longPress.timer);
    longPress = null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    app.userActive();
    view.velocity = [0, 0];
    if (pointers.size === 1) {
      drag = { x: e.clientX, y: e.clientY, samples: [] };
      if (e.pointerType === 'touch') {
        const start = toScreen(e.clientX, e.clientY);
        longPress = {
          x: e.clientX, y: e.clientY,
          timer: setTimeout(() => { longPress.active = true; app.probe(true, start); }, 520),
        };
      }
    } else if (pointers.size === 2) {
      cancelLongPress();
      drag = null;
      gesture = twoPointerState();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    lastHover = toScreen(e.clientX, e.clientY);
    app.hover(lastHover);
    if (!p) return;
    const prev = { ...p };
    p.x = e.clientX;
    p.y = e.clientY;

    if (longPress) {
      if (longPress.active) { app.probe(true, lastHover); return; }
      if (Math.hypot(e.clientX - longPress.x, e.clientY - longPress.y) > 10) cancelLongPress();
    }

    if (pointers.size === 1 && drag) {
      const dx = (p.x - prev.x) * dpr();
      const dy = -(p.y - prev.y) * dpr();
      view.pan(dx, dy);
      const t = performance.now();
      drag.samples.push({ t, dx, dy });
      while (drag.samples.length && t - drag.samples[0].t > 90) drag.samples.shift();
      app.userActive();
    } else if (pointers.size === 2 && gesture) {
      const g = twoPointerState();
      view.pan(g.cx - gesture.cx, g.cy - gesture.cy);
      if (gesture.dist > 0) view.zoomAt(g.cx, g.cy, g.dist / gesture.dist, true);
      let da = g.angle - gesture.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      view.rotateAt(g.cx, g.cy, -da, true);
      gesture = g;
      app.userActive();
    }
  });

  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (longPress?.active) app.probe(false);
    cancelLongPress();
    if (drag && pointers.size === 0) {
      const s = drag.samples;
      if (s.length > 1) {
        const span = Math.max(16, s[s.length - 1].t - s[0].t);
        const vx = s.reduce((a, b) => a + b.dx, 0) / span * 1000;
        const vy = s.reduce((a, b) => a + b.dy, 0) / span * 1000;
        if (Math.hypot(vx, vy) > 120 && performance.now() - s[s.length - 1].t < 60) view.fling(vx, vy);
      }
      drag = null;
    }
    if (pointers.size === 1) {
      const [p] = pointers.values();
      drag = { x: p.x, y: p.y, samples: [] };
      gesture = null;
    }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => { lastHover = null; app.hover(null); });

  canvas.addEventListener('dblclick', (e) => {
    const [sx, sy] = toScreen(e.clientX, e.clientY);
    view.zoomAt(sx, sy, e.shiftKey || e.altKey ? 1 / 3 : 3);
    app.userActive();
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    app.userActive();
    const [sx, sy] = toScreen(e.clientX, e.clientY);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    const dy = e.deltaY * unit;
    if (e.ctrlKey) {
      // Trackpad pinch in Chrome/Firefox/Edge arrives as ctrl + wheel.
      view.zoomAt(sx, sy, Math.exp(-dy * 0.012), true);
    } else if (e.shiftKey || e.altKey) {
      view.rotateAt(sx, sy, dy * 0.0025);
    } else {
      view.zoomAt(sx, sy, Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0022));
    }
  }, { passive: false });

  // Safari trackpad pinch + rotate (macOS). Touch screens use pointers instead.
  canvas.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    if (pointers.size) return;
    safariGesture = { scale: 1, rotation: 0 };
  });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (!safariGesture || pointers.size) return;
    const [sx, sy] = lastHover || [0, 0];
    view.zoomAt(sx, sy, e.scale / safariGesture.scale, true);
    view.rotateAt(sx, sy, ((e.rotation - safariGesture.rotation) * Math.PI) / 180, true);
    safariGesture = { scale: e.scale, rotation: e.rotation };
    app.userActive();
  });
  canvas.addEventListener('gestureend', (e) => { e.preventDefault(); safariGesture = null; });

  // ---------------------------------------------------------------- keyboard
  const held = new Set();
  const PAN_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

  function updateKeyPan() {
    let x = 0, y = 0;
    for (const k of held) if (PAN_KEYS[k]) { x += PAN_KEYS[k][0]; y += PAN_KEYS[k][1]; }
    view.keyPan = [x, y];
  }

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
    if (e.metaKey || e.ctrlKey) return;
    if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLButtonElement) return;
    const navigates = PAN_KEYS[e.key] || '+=-_qQeE,<.>0'.includes(e.key);
    app.userActive(navigates ? 'navigate' : 'key');
    if (PAN_KEYS[e.key]) { held.add(e.key); updateKeyPan(); e.preventDefault(); return; }
    switch (e.key) {
      case '+': case '=': view.zoomAt(0, 0, 1.6); break;
      case '-': case '_': view.zoomAt(0, 0, 1 / 1.6); break;
      case 'q': case 'Q': case ',': case '<': view.rotateAt(0, 0, -0.15); break;
      case 'e': case 'E': case '.': case '>': view.rotateAt(0, 0, 0.15); break;
      case '0': view.setRotation(0); break;
      case ' ':
        e.preventDefault();
        if (!e.repeat) app.probe(true, lastHover || [0, 0]);
        break;
      default:
        if (app.command(e.key, e)) e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (PAN_KEYS[e.key]) { held.delete(e.key); updateKeyPan(); }
    if (e.key === ' ') app.probe(false);
  });

  window.addEventListener('blur', () => { held.clear(); updateKeyPan(); app.probe(false); });

  return { lastHover: () => lastHover };
}
