#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D u_glass;
uniform vec2 u_size;
uniform vec2 u_grid;
uniform float u_time;
uniform float u_unit;
uniform vec2 u_center;
uniform float u_waves;
uniform float u_depth;

out vec2 v_from;
out vec3 v_tint;

vec3 spectrum(float wave) {
  vec3 blue = vec3(0.16, 0.10, 0.92);
  vec3 violet = vec3(0.34, 0.09, 0.80);
  vec3 crimson = vec3(1.0, 0.07, 0.14);
  return wave < 0.5 ? mix(blue, violet, wave * 2.0)
                    : mix(violet, crimson, wave * 2.0 - 1.0);
}

void main() {
  int row = int(u_grid.x) + 1;
  vec2 at = vec2(float(gl_VertexID % row), float(gl_VertexID / row));
  // Each wavelength crosses the glass between the points of the others, so the
  // corners of the grid never line up into steps.
  at += fract(vec2(0.7549, 0.5698) * float(gl_InstanceID)) - 0.5;
  vec2 q = (at / u_grid * 2.0 - 1.0) * vec2(2.0, 1.25);
  vec2 from = u_center + q * u_unit;
  float wave = (float(gl_InstanceID) + 0.5) / u_waves;
  vec2 bend = textureLod(u_glass, (at + 0.5) / (u_grid + 1.0), 0.0).xy;
  vec2 land = from + bend * u_unit * (u_depth + 0.13 * wave);

  // One side of the glass holds the ember, the other the night.
  float warm = smoothstep(-0.5, 1.1, q.x + 0.35 * sin(q.y * 2.0 + u_time * 0.2));
  vec3 stain = mix(vec3(0.42, 0.72, 1.05), vec3(1.4, 0.8, 0.42), warm);
  float rim = 1.0 - smoothstep(0.35, 1.0, length(q / vec2(1.95, 1.2)));
  v_tint = spectrum(wave) * stain * rim * 2.4 / u_waves;
  v_from = from;
  gl_Position = vec4(land / u_size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
