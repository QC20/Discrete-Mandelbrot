// Shareable state in the URL hash, e.g.
//   #x=-0.7389531763422724&y=-0.2333278610237736&z=3.373&d=4&s=blocks_tone_paper_3_1_2.2
// z is log10 of the zoom so deep locations stay readable; s is the style as
// shape_colour_palette_cell_dither_density.

const num = (v) => (v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

export function encodeState(s) {
  const p = new URLSearchParams();
  p.set('x', s.cx.toPrecision(17));
  p.set('y', s.cy.toPrecision(17));
  p.set('z', Math.log10(s.zoom).toFixed(4));
  if (s.rot) p.set('r', s.rot.toFixed(4));
  p.set('d', String(Math.round(s.degree * 1000) / 1000));
  if (s.style) {
    const st = s.style;
    p.set('s', [st.shape, st.color, st.palette, st.cell, st.dither ? 1 : 0, st.density].join('_'));
  }
  if (s.julia) p.set('j', `${s.juliaC[0].toPrecision(12)},${s.juliaC[1].toPrecision(12)}`);
  if (s.iterBoost && s.iterBoost !== 1) p.set('i', s.iterBoost.toFixed(2));
  return p.toString();
}

export function decodeState(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const out = {};
  const x = num(p.get('x')), y = num(p.get('y')), z = num(p.get('z'));
  if (x !== undefined && y !== undefined) { out.cx = x; out.cy = y; }
  if (z !== undefined) out.zoom = Math.pow(10, Math.min(14, Math.max(-1, z)));
  const r = num(p.get('r'));
  if (r !== undefined) out.rot = r;
  const d = num(p.get('d'));
  if (d !== undefined) out.degree = Math.min(8, Math.max(2, d));
  const st = (p.get('s') || '').split('_');
  if (st.length === 6) {
    out.style = {
      shape: st[0], color: st[1], palette: st[2],
      cell: num(st[3]), dither: st[4] === '1', density: num(st[5]),
    };
  }
  const j = p.get('j');
  if (j) {
    const [a, b] = j.split(',').map(Number);
    if (Number.isFinite(a) && Number.isFinite(b)) { out.julia = true; out.juliaC = [a, b]; }
  }
  const i = num(p.get('i'));
  if (i !== undefined) out.iterBoost = Math.min(8, Math.max(0.25, i));
  if (p.has('kiosk')) out.kiosk = true;
  return out;
}
