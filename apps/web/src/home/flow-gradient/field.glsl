// The flowing colour field of the homepage, in CSS pixels from the top left of
// the canvas.
uniform vec2 u_size;
uniform float u_time;
uniform float u_scale;
uniform vec3 u_colorTop;
uniform vec3 u_colorBottom;
uniform vec3 u_colorAltTop;
uniform vec3 u_colorAltBottom;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y +
                           vec4(0.0, i1.y, i2.y, 1.0)) +
                   i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(
      vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(
      0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2),
                                 dot(p3, x3)));
}

const float FLOW_AMPLITUDE = 0.45;

float flowNoise(vec2 p) {
  return snoise(vec3(p.x * 0.0021 / u_scale - u_time * 0.05,
                     p.y * 0.0021 / u_scale + u_time * 0.07, u_time * 0.07));
}

// The height, from 0 at the top to 1 at the bottom, where the gradient takes
// the colour that the flow has carried to `p`.
float flowSource(vec2 p) {
  float screenY = p.y / u_size.y * 2.0 - 1.0;
  float sourceY = screenY;
  for (int i = 0; i < 3; i++) {
    float taper = min((1.0 - sourceY) / FLOW_AMPLITUDE, 1.0) *
                  min((1.0 + sourceY) / 0.1, 1.0);
    sourceY = clamp(
        screenY + FLOW_AMPLITUDE * max(taper, 0.0) *
                      flowNoise(vec2(p.x, (sourceY * 0.5 + 0.5) * u_size.y)),
        -1.0, 1.0);
  }
  return sourceY * 0.5 + 0.5;
}

// The colours alone, without the fade into the page.
vec3 flowHue(vec2 p, float source) {
  vec2 q = vec2(p.x, source * u_size.y) * 0.0021 / u_scale;
  float ember = snoise(vec3(q.x - u_time * 0.05, q.y + u_time * 0.05,
                            u_time * 0.1)) * 0.5 + 0.5;
  return mix(u_colorTop, u_colorBottom, source) +
         mix(u_colorAltTop, u_colorAltBottom, source) * ember * ember;
}

// 1 where the field shows in full, 0 where only the page background is left.
float flowPresence(float source) {
  return clamp(1.0 - source * 1.1111, 0.0, 1.0);
}

uniform vec2 u_target;
out vec4 outColor;

void main() {
  vec2 p = gl_FragCoord.xy / u_target * u_size;
  float source = flowSource(p);
  outColor = vec4(flowHue(p, source), flowPresence(source));
}
