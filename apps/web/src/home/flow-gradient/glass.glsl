// How far each point of an unseen sheet of glass bends the light that falls
// through it, in units of the sheet.
uniform vec2 u_grid;
uniform float u_time;
uniform float u_unit;
uniform vec2 u_center;
uniform vec3 u_finger;
uniform vec3 u_rings[2];
out vec4 outColor;

vec2 wave(vec2 q, vec2 k, float height, float phase) {
  return k * height * cos(dot(k, q) + phase);
}

vec2 slope(vec2 q) {
  float t = u_time;
  // The two wide waves only sway, so the light stays beside the headline.
  float sway = 0.55 * sin(t * 0.31) + 0.2 * sin(t * 0.73 + 1.0);
  float roll = 0.8 * sin(t * 0.23 + 0.6) + 0.25 * sin(t * 0.61);
  return wave(q, vec2(1.9, 1.7), 0.25, 0.5 + sway) +
         wave(q, vec2(-1.5, 2.9), 0.13, 1.7 - roll + 0.6 * sin(q.x * 1.2 + t * 0.19)) +
         wave(q, vec2(3.9, 1.2), 0.046, -0.6 + 0.9 * sin(q.y * 1.8 - t * 0.27) + t * 0.42) +
         wave(q, vec2(-2.4, 6.4), 0.013, 2.6 + t * 0.57);
}

void main() {
  vec2 q = ((gl_FragCoord.xy - 0.5) / u_grid * 2.0 - 1.0) * vec2(2.0, 1.25);
  vec2 from = u_center + q * u_unit;
  vec2 bend = slope(q);

  // A finger presses a lens into the glass, and a stone sends out a ring.
  vec2 off = (from + bend * u_unit * 0.68 - u_finger.xy) / (u_unit * 0.42);
  bend -= off * 0.36 * u_finger.z * exp(-dot(off, off));
  for (int i = 0; i < 2; i++) {
    vec2 away = (from + bend * u_unit * 0.68 - u_rings[i].xy) / u_unit;
    float d = length(away) + 1e-3;
    float front = (d - u_rings[i].z * 0.95) / 0.13;
    bend += away / d * 0.17 * front * exp(-front * front - u_rings[i].z * 1.5);
  }
  outColor = vec4(bend, 0.0, 1.0);
}
