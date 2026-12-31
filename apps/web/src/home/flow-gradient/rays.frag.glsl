in vec2 v_from;
in vec3 v_tint;
uniform float u_density;
out vec4 outColor;

// A point is as bright as the piece of glass that sends its light there.
void main() {
  vec2 dx = dFdx(v_from);
  vec2 dy = dFdy(v_from);
  float gather = abs(dx.x * dy.y - dx.y * dy.x) * u_density * u_density;
  outColor = vec4(v_tint * min(gather, 26.0), 1.0);
}
