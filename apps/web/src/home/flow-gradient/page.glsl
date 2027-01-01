uniform sampler2D u_light;
uniform sampler2D u_field;
uniform vec2 u_size;
uniform float u_density;
uniform float u_stage;
uniform float u_screenTop;
uniform float u_power;
uniform float u_dark;
uniform vec3 u_colorBackground;
out vec4 outColor;

float hash(vec2 p, float seed) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 lightAt(vec2 p) {
  return texture(u_light, vec2(p.x, u_size.y - p.y) / u_size).rgb;
}

// Hides the fine weave that the grid of rays leaves where the light is bright.
vec3 smoothLightAt(vec2 p) {
  vec2 near = vec2(1.1, 0.45);
  return (lightAt(p) * 2.0 + lightAt(p + near) + lightAt(p - near) +
          lightAt(p + near.yx * vec2(-1.0, 1.0)) +
          lightAt(p + near.yx * vec2(1.0, -1.0))) / 6.0;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_size.y * u_density - gl_FragCoord.y) / u_density;
  vec2 grain = floor(gl_FragCoord.xy);
  float far = hash(grain, 0.0);
  float turn = hash(grain, 0.37) * 6.2832;
  float keep = hash(grain, 0.71);

  // Each grain of the paper takes its light from a little further up the beam,
  // so one side of a shape stays sharp and the other scatters into grains.
  vec2 drift = vec2(0.62, -0.78) * far * far * 58.0 +
               vec2(cos(turn), sin(turn)) * far * 9.0;
  vec3 sharp = smoothLightAt(p);
  vec3 loose = lightAt(p + drift);
  // A loose grain keeps its colour: only the lines themselves burn white.
  loose *= 1.0 / (1.0 + max(loose.r, max(loose.g, loose.b)) * 0.42);
  vec3 light = max(sharp, loose) * u_power *
               (1.0 - smoothstep(0.3, 0.92, p.y / u_stage));
  float energy = max(light.r, max(light.g, light.b));

  // Where the light runs out, fewer grains catch it, instead of each one less.
  float caught = smoothstep(keep - 0.3, keep + 0.3, 1.0 - exp(-energy * 1.5));
  light *= mix(1.0, caught * 1.45, exp(-energy * 0.55) * 0.85);
  energy = max(light.r, max(light.g, light.b));

  vec4 field = texture(u_field, p / u_size);
  // Nothing burns or deepens behind the headline, so that it stays easy to read.
  float open = 1.0 - smoothstep(0.38, 0.6, p.y / u_stage);

  // Dim light keeps deep colour, and only the gathered lines burn white.
  vec3 deep = light * mix(0.34, 0.62, smoothstep(0.2, 2.0, energy)) *
              mix(0.55, 1.0, open);
  vec3 burn = vec3(0.9, 0.66, 0.78) * smoothstep(3.0, 11.0, energy) * 2.4 * open;
  vec3 dark = 1.0 - exp(-deep - burn - field.rgb * field.a * 0.55);

  // On a white page light can only be colour, so it deepens where it gathers
  // and turns white in the thinnest lines alone.
  vec3 chroma = light / max(energy, 1e-3);
  vec3 ink = (1.0 - chroma) * vec3(0.92, 0.98, 0.62);
  float depth = 1.5 * (1.0 - exp(-energy * 0.55)) *
                mix(0.42, 1.0, open);
  vec3 wash = mix(vec3(1.0), field.rgb / max(field.r, max(field.g, field.b)),
                  field.a * 0.34);
  vec3 pale = exp(-ink * depth) * wash;
  // The buttons at the top are white, so the lines behind them keep their colour.
  pale = mix(pale, vec3(1.0), smoothstep(9.0, 24.0, energy) * 0.92 *
                                  smoothstep(60.0, 120.0, p.y - u_screenTop));

  vec3 color = mix(pale * u_colorBackground,
                   mix(u_colorBackground, vec3(1.0), dark), u_dark);
  // Breaks up the bands that 8 bits leave in a slow gradient.
  outColor = vec4(color + (keep - 0.5) / 255.0, 1.0);
}
