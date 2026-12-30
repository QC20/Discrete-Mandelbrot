#version 300 es
// One oversized triangle covers the viewport; cheaper than a quad.
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
