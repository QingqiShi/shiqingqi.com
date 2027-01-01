// A faint, grainy light in the middle of the wheel of projects, in the colours
// of the first screen. It breathes: it swells and brightens, and sinks back.
uniform vec2 u_size;
uniform float u_density;
uniform float u_time;
uniform float u_power;
uniform float u_dark;
uniform vec3 u_colorBackground;
out vec4 outColor;

const float BREATH_SECONDS = 7.0;

float hash(vec2 p, float seed) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float pool(vec2 q, vec2 middle, float radius) {
  vec2 off = (q - middle) / radius;
  return exp(-dot(off, off));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_size.y * u_density - gl_FragCoord.y) / u_density;
  vec2 q = p / u_size * 2.0 - 1.0;
  float t = u_time;
  float breath = 0.5 - 0.5 * cos(t * 6.2832 / BREATH_SECONDS);

  // Each grain takes its light from a little further away, so the edge of the
  // light scatters into grains.
  vec2 grain = floor(gl_FragCoord.xy);
  float turn = hash(grain, 0.37) * 6.2832;
  float far = hash(grain, 0.0);
  float keep = hash(grain, 0.71);
  q += vec2(cos(turn), sin(turn)) * far * far * 0.22;

  float away = length(q);
  q += 0.12 * sin(q.yx * 3.1 + t * vec2(0.31, 0.27));
  float swell = 0.44 + 0.12 * breath;
  vec3 light =
      vec3(0.20, 0.16, 1.00) * pool(q, 0.50 * vec2(cos(t * 0.13 + 2.6), sin(t * 0.17 + 2.6)), swell * 1.15) +
      vec3(0.50, 0.16, 0.95) * pool(q, 0.42 * vec2(cos(t * 0.11 + 4.6), sin(t * 0.15 + 4.6)), swell) +
      vec3(1.00, 0.14, 0.34) * pool(q, 0.50 * vec2(cos(t * 0.15 + 0.3), sin(t * 0.12 + 0.3)), swell);
  light *= (1.0 - smoothstep(0.5, 0.98, away)) * mix(0.55, 1.0, breath) * u_power;
  float energy = max(light.r, max(light.g, light.b));
  light *= 0.45 + 0.9 * smoothstep(keep - 0.35, keep + 0.35, energy * 1.1);

  vec3 glow = 1.0 - exp(-light * 0.2);
  vec3 ink = (energy - light / max(energy, 1e-3) * energy);
  vec3 color = mix(u_colorBackground * exp(-ink * 0.2),
                   u_colorBackground + (1.0 - u_colorBackground) * glow, u_dark);
  outColor = vec4(color + (keep - 0.5) / 255.0, 1.0);
}
