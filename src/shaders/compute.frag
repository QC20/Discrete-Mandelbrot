#version 300 es
// PASS 1: evaluate the fractal once per *cell*, not per pixel.
//
// The output texture has one texel per block of the discrete grid. Each texel
// super-samples its block (uSamples x uSamples points) and stores:
//   r = coverage   fraction of samples inside the set (0..1)
//   g = mu         mean smooth escape time of the escaped samples
//   b = decomp     fraction of escaped samples with Im(z) > 0 (binary decomposition)
//
// Two iteration paths:
//   uMode 0  perturbation against a float64 reference orbit computed on the CPU,
//            with rebasing, so no glitch detection is needed. Deep zoom.
//   uMode 1  direct float32 iteration. Used for Julia sets and non-integer
//            degrees (the "morph" animation), where perturbation does not apply.
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uRef;      // reference orbit, RG32F, row-major, REF_W wide
uniform int   uRefLen;
uniform int   uMode;
uniform int   uMaxIter;
uniform int   uDegreeI;      // integer degree, or 0 when the degree is fractional
uniform float uDegree;
uniform bool  uJulia;
uniform vec2  uJuliaC;
uniform vec2  uCenterHi;     // view centre split into hi + lo floats (direct path)
uniform vec2  uCenterLo;
uniform vec2  uRes;          // size of the image being rendered, device px
uniform vec2  uOrigin;       // device-px position of cell (0,0)'s lower-left corner
uniform float uCell;         // device px per cell
uniform int   uSamples;      // samples per axis per cell (1..4)
uniform float uScale;        // complex units per device px
uniform vec2  uRot;          // (cos, sin) of the view rotation

out vec4 outColor;

const int   REF_W    = 1024;
const int   MAX_ITER = 20000;
const float BAIL     = 1.0e4;

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

vec2 refAt(int m) { return texelFetch(uRef, ivec2(m % REF_W, m / REF_W), 0).xy; }

vec2 cpowi(vec2 z, int d) {
  vec2 r = z;
  for (int k = 1; k < 8; k++) { if (k >= d) break; r = cmul(r, z); }
  return r;
}

vec2 cpowf(vec2 z, float d) {
  float r2 = dot(z, z);
  if (r2 == 0.0) return vec2(0.0);
  float a = atan(z.y, z.x) * d;
  return pow(r2, 0.5 * d) * vec2(cos(a), sin(a));
}

float smoothMu(int i, float r2) {
  return float(i) + 1.0 - log(0.5 * log(r2)) / log(uDegree);
}

// Returns (escaped, mu, im>0).
vec3 iteratePerturb(vec2 dc) {
  vec2 dz = vec2(0.0);
  int m = 0;
  for (int i = 0; i < MAX_ITER; i++) {
    if (i >= uMaxIter) break;
    vec2 Z = refAt(m);
    vec2 z = Z + dz;
    float r2 = dot(z, z);
    if (r2 > BAIL) return vec3(1.0, smoothMu(i, r2), z.y > 0.0 ? 1.0 : 0.0);
    // Rebase: when the full orbit is closer to the critical point than the
    // delta is (or the reference has run out), restart the reference from 0.
    if (r2 < dot(dz, dz) || m >= uRefLen - 1) {
      dz = z;
      Z = vec2(0.0);
      m = 0;
    }
    // (Z+dz)^d - Z^d = dz * sum_{k<d} z^k Z^(d-1-k), evaluated with Horner's rule:
    // exact algebra, no cancellation between large terms.
    vec2 s = vec2(1.0, 0.0);
    vec2 zp = vec2(1.0, 0.0);
    for (int k = 1; k < 8; k++) {
      if (k >= uDegreeI) break;
      zp = cmul(zp, Z);
      s = cmul(s, z) + zp;
    }
    dz = cmul(dz, s) + dc;
    m++;
  }
  return vec3(0.0, float(uMaxIter), 0.0);
}

vec3 iterateDirect(vec2 off) {
  vec2 p = uCenterHi + (uCenterLo + off);
  vec2 z = uJulia ? p : vec2(0.0);
  vec2 c = uJulia ? uJuliaC : p;
  for (int i = 0; i < MAX_ITER; i++) {
    if (i >= uMaxIter) break;
    float r2 = dot(z, z);
    if (r2 > BAIL) return vec3(1.0, smoothMu(i, r2), z.y > 0.0 ? 1.0 : 0.0);
    z = (uDegreeI > 0 ? cpowi(z, uDegreeI) : cpowf(z, uDegree)) + c;
  }
  return vec3(0.0, float(uMaxIter), 0.0);
}

void main() {
  vec2 base = uOrigin + floor(gl_FragCoord.xy) * uCell;
  float n = float(uSamples);
  float inside = 0.0, escaped = 0.0, muSum = 0.0, dec = 0.0;

  for (int sy = 0; sy < 4; sy++) {
    if (sy >= uSamples) break;
    for (int sx = 0; sx < 4; sx++) {
      if (sx >= uSamples) break;
      vec2 px = base + (vec2(float(sx), float(sy)) + 0.5) / n * uCell;
      vec2 o = px - 0.5 * uRes;
      vec2 off = vec2(o.x * uRot.x - o.y * uRot.y, o.x * uRot.y + o.y * uRot.x) * uScale;
      vec3 r = uMode == 0 ? iteratePerturb(off) : iterateDirect(off);
      if (r.x > 0.5) { escaped += 1.0; muSum += r.y; dec += r.z; }
      else inside += 1.0;
    }
  }

  float total = n * n;
  outColor = vec4(inside / total,
                  escaped > 0.0 ? muSum / escaped : 0.0,
                  escaped > 0.0 ? dec / escaped : 0.0,
                  1.0);
}
