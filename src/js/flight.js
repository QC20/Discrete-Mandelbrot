// "Fly to" camera paths after van Wijk & Nuij, "Smooth and efficient zooming
// and panning" (InfoVis 2003): the optimal path zooms out while it travels and
// back in as it arrives, so a dive from the whole set to a point 10^-10 wide
// reads as one continuous motion. Same model as d3.interpolateZoom and
// Mapbox flyTo. Ends are eased (Reach & North point out the raw path starts and
// stops with a velocity jump).

const RHO = Math.SQRT2;

/**
 * a, b: { cx, cy, zoom, rot }. Returns { at(t) -> view, duration (s) }.
 * Works in w = visible height (3 / zoom) so the maths is in world units.
 */
export function flight(a, b, speed = 1) {
  const w0 = 3 / a.zoom, w1 = 3 / b.zoom;
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const d2 = dx * dx + dy * dy;
  const rho2 = RHO * RHO, rho4 = rho2 * rho2;
  let S, path;

  if (d2 < 1e-24 || d2 / (w0 * w0) < 1e-12) {
    S = Math.log(w1 / w0) / RHO;
    path = (s) => [a.cx + (s / (S || 1)) * dx, a.cy + (s / (S || 1)) * dy, w0 * Math.exp(RHO * s)];
    if (!S) path = (s) => [a.cx, a.cy, w0];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
    const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    S = (r1 - r0) / RHO;
    const coshr0 = Math.cosh(r0), sinhr0 = Math.sinh(r0);
    path = (s) => {
      const u = (w0 / (rho2 * d1)) * (coshr0 * Math.tanh(RHO * s + r0) - sinhr0);
      return [a.cx + u * dx, a.cy + u * dy, (w0 * coshr0) / Math.cosh(RHO * s + r0)];
    };
  }

  const span = Math.abs(S);
  const duration = Math.min(16, Math.max(1.1, span * 0.62)) / speed;
  const dRot = Math.atan2(Math.sin(b.rot - a.rot), Math.cos(b.rot - a.rot));

  return {
    duration,
    at(t) {
      const tt = Math.min(1, Math.max(0, t));
      const e = tt * tt * (3 - 2 * tt); // smoothstep: no velocity jump at the ends
      if (tt >= 1) return { cx: b.cx, cy: b.cy, zoom: b.zoom, rot: b.rot };
      const [cx, cy, w] = path(e * S);
      return { cx, cy, zoom: 3 / w, rot: a.rot + dRot * e };
    },
  };
}
