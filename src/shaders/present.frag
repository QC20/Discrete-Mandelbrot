#version 300 es
// PASS 2: turn the per-cell data into the discrete image.
//
// Everything is quantised: space (cells), colour (small palettes, ordered
// dithering) and form (one of five cell renderers):
//   0 blocks     solid squares, the original look
//   1 mosaic     tiles separated by grout, LED / tile wall
//   2 halftone   one ink dot per cell, area proportional to tone
//   3 ascii      one glyph per cell, picked by density
//   4 quadtree   uniform regions merge into larger blocks (Mariani–Silver)
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uCells;
uniform sampler2D uGlyphs;      // horizontal strip of uGlyphCount glyphs (R8)
uniform int   uGlyphCount;
uniform vec2  uViewOrigin;      // lower-left of the viewport we draw into, device px
uniform vec2  uOrigin;          // cell (0,0) lower-left, relative to the viewport
uniform float uCell;
uniform ivec2 uGrid;            // cells in the texture
uniform int   uShape;
uniform int   uColorMode;       // 0 binary, 1 bands, 2 tone ramp, 3 decomposition
uniform bool  uDither;
uniform vec3  uPalette[8];
uniform int   uPalSize;
uniform float uPhase;           // colour-cycling offset
uniform float uDensity;         // bands per doubling of the escape time
uniform float uGap;             // mosaic grout, fraction of a cell

out vec4 outColor;

const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);

vec4 cellAt(ivec2 c) {
  return texelFetch(uCells, clamp(c, ivec2(0), uGrid - 1), 0);
}

float bayer(ivec2 c) {
  return (float(BAYER[(c.y & 3) * 4 + (c.x & 3)]) + 0.5) / 16.0;
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// Log scaling keeps bands a similar width at every depth (sqrt or linear
// scaling packs dozens of bands into a deep view and reads as static).
float bandPos(vec4 d) {
  return log2(max(d.y, 0.0) + 1.0) * uDensity + uPhase;
}

// Tone ramp: a triangle wave that never quite reaches the ink, so the set
// itself always stays the darkest, solid shape. 0.18 = darkest, 1 = paper.
float toneOf(vec4 d) {
  return mix(0.18, 1.0, abs(fract(bandPos(d) * 0.5) * 2.0 - 1.0));
}

// The discrete colour index of a cell. 0 is always the "ink" (inside the set).
int colorIndex(vec4 d, ivec2 c, bool dither) {
  if (d.x >= 0.5) return 0;                     // majority vote: inside
  if (uColorMode == 0) return 1;
  if (uColorMode == 3) return d.z >= 0.5 ? 1 : (uPalSize > 2 ? 2 : 0);

  float t = dither ? bayer(c) : 0.5;

  if (uColorMode == 1) {                        // cycling bands over palette[1..n-1]
    float pos = bandPos(d);
    int bands = max(uPalSize - 1, 1);
    int i = int(floor(pos)) + (fract(pos) > t ? 1 : 0);
    return 1 + ((i % bands) + bands) % bands;
  }

  float x = toneOf(d) * float(uPalSize - 1);    // tone ramp through the palette
  int i = int(floor(x)) + (fract(x) > t ? 1 : 0);
  return clamp(i, 0, uPalSize - 1);
}

// How much "ink" a cell carries, for the halftone and ASCII renderers.
// In tone mode this is continuous; otherwise it follows the palette's luminance.
float inkAmount(vec4 d, int ci) {
  if (ci == 0) return 1.0;
  if (uColorMode == 2) return mix(1.0 - toneOf(d), 1.0, d.x);
  vec3 ink = uPalette[0], paper = uPalette[1];
  float span = luma(paper) - luma(ink);
  float ext = abs(span) < 1e-3 ? 0.0 : clamp((luma(paper) - luma(uPalette[ci])) / span, 0.0, 1.0);
  return mix(ext, 1.0, d.x);
}

void main() {
  vec2 p = gl_FragCoord.xy - uViewOrigin;
  vec2 q = (p - uOrigin) / uCell;
  ivec2 c = ivec2(floor(q));
  vec2 f = fract(q);
  vec4 d = cellAt(c);
  vec3 ink = uPalette[0], paper = uPalette[1];
  float aa = 1.0 / max(uCell, 1.0);

  if (uShape == 4) {
    // Quadtree: from the largest block down, keep the first level whose border
    // samples (corners, edge midpoints, centre) all share one colour.
    ivec2 bo = c;
    int size = 1;
    for (int l = 4; l >= 1; l--) {
      int s = 1 << l;
      ivec2 o = ivec2(floor(vec2(c) / float(s))) * s;
      int k = colorIndex(cellAt(o), o, false);
      int e = s - 1, h = s / 2;
      bool uniformBlock =
        colorIndex(cellAt(o + ivec2(e, 0)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(0, e)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(e, e)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(h, h)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(h, 0)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(0, h)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(e, h)), o, false) == k &&
        colorIndex(cellAt(o + ivec2(h, e)), o, false) == k;
      if (uniformBlock) { bo = o; size = s; break; }
    }
    vec3 col = uPalette[colorIndex(cellAt(bo), bo, false)];
    vec2 bp = p - (uOrigin + vec2(bo) * uCell);
    float lw = max(1.0, floor(uCell * 0.18));
    if (bp.x < lw || bp.y < lw) col = ink;      // each block draws its left and bottom edge
    outColor = vec4(col, 1.0);
    return;
  }

  int ci = colorIndex(d, c, uDither);
  vec3 col = uPalette[ci];

  if (uShape == 1) {
    vec2 e = abs(f - 0.5);
    float r = 0.12;
    vec2 k = max(e - (0.5 - uGap - r), 0.0);
    float a = smoothstep(r + aa, r - aa, length(k));
    outColor = vec4(mix(ink * 0.8, col, a), 1.0);
    return;
  }

  if (uShape == 2) {
    float amount = inkAmount(d, ci);
    float radius = sqrt(amount) * 0.71;          // full ink: dots meet across the diagonal
    float a = smoothstep(radius + aa, radius - aa, length(f - 0.5));
    outColor = vec4(mix(paper, ink, a), 1.0);
    return;
  }

  if (uShape == 3) {
    float amount = inkAmount(d, ci);
    float g = floor(amount * float(uGlyphCount - 1) + 0.5);
    vec2 uv = vec2((g + clamp(f.x, 0.02, 0.98)) / float(uGlyphCount), 1.0 - f.y);
    float a = texture(uGlyphs, uv).r;
    outColor = vec4(mix(paper, ink, a), 1.0);
    return;
  }

  outColor = vec4(col, 1.0);
}
