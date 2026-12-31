import { d, std, tgpu } from "typegpu";
import { causticLayout, causticRaysLayout } from "./caustic-layout.ts";
import { CAUSTIC } from "./caustic.ts";
import { contentAt } from "./content-at.ts";
import { effectClip } from "./effect-clip.ts";
import {
  effectElementDistance,
  effectGrayscale,
} from "./effect-element-distance.ts";
import { elementQuad, fragmentToPage } from "./element-quad.ts";
import { pageLayout } from "./page-layout.ts";
import { hash3 } from "./pcg.ts";
import { targetLayout } from "./target-layout.ts";

const SHEET = d.vec2f(...CAUSTIC.sheet);
const RIM = d.vec2f(...CAUSTIC.rim);
/** The most light that one wavelength brings to a point. */
const MOST_LIGHT = 26;
/** How far the loose grains drift, in units. */
const GRAIN_DRIFT = 0.167;
const GRAIN_SPREAD = 0.026;
/** How far the taps that smooth the light are from a point, in px. */
const TAP = 1.7;
/** How far to the left of the middle of the glass the light runs out, in units. */
const REACH = d.vec2f(0.8, 1.45);
/** The width of the element's border, which the light leaves free. */
const EDGE = 1;

const wave = tgpu.fn(
  [d.vec2f, d.vec2f, d.f32, d.f32],
  d.vec2f,
)((at, along, height, phase) => {
  "use gpu";
  return along.mul(height * std.cos(std.dot(along, at) + phase));
});

/** How far a point of the glass bends the light that falls through it. */
const bendAt = tgpu.fn(
  [d.vec2f, d.f32],
  d.vec2f,
)((at, time) => {
  "use gpu";
  const sway = 0.55 * std.sin(time * 0.31) + 0.2 * std.sin(time * 0.73 + 1);
  const roll = 0.8 * std.sin(time * 0.23 + 0.6) + 0.25 * std.sin(time * 0.61);
  return wave(at, d.vec2f(1.9, 1.7), 0.25, 0.5 + sway)
    .add(
      wave(
        at,
        d.vec2f(-1.5, 2.9),
        0.13,
        1.7 - roll + 0.6 * std.sin(at.x * 1.2 + time * 0.19),
      ),
    )
    .add(
      wave(
        at,
        d.vec2f(3.9, 1.2),
        0.046,
        -0.6 + 0.9 * std.sin(at.y * 1.8 - time * 0.27) + time * 0.42,
      ),
    )
    .add(wave(at, d.vec2f(-2.4, 6.4), 0.013, 2.6 + time * 0.57));
});

const spectrumAt = tgpu.fn(
  [d.f32],
  d.vec3f,
)((wavelength) => {
  "use gpu";
  const violet = d.vec3f(0.34, 0.09, 0.8);
  if (wavelength < 0.5) {
    return std.mix(d.vec3f(0.16, 0.1, 0.92), violet, wavelength * 2);
  }
  return std.mix(violet, d.vec3f(1, 0.07, 0.14), wavelength * 2 - 1);
});

const raysVarying = {
  position: d.builtin.position,
  glass: d.vec2f,
  tint: d.vec3f,
};

/**
 * One point of the glass, for one wavelength, moved to where its light lands.
 * Each wavelength bends by a different amount, which parts the colours.
 */
const raysVertex = tgpu.vertexFn({
  in: { vertex: d.builtin.vertexIndex, instance: d.builtin.instanceIndex },
  out: raysVarying,
})((input) => {
  "use gpu";
  const caustic = causticRaysLayout.$.caustic;
  const unit = caustic.size.y * CAUSTIC.unit;
  const across = d.u32(CAUSTIC.columns + 1);
  const shift = d.f32(input.instance);
  // Each wavelength crosses the glass between the points of the others, so
  // the corners of the grid never line up into steps.
  const at = d.vec2f(
    d.f32(input.vertex % across) + std.fract(0.7549 * shift) - 0.5,
    d.f32(d.u32(input.vertex / across)) + std.fract(0.5698 * shift) - 0.5,
  );
  const glass = at
    .div(d.vec2f(CAUSTIC.columns, CAUSTIC.rows))
    .mul(2)
    .sub(1)
    .mul(SHEET);
  const start = caustic.centre.add(glass.mul(unit));
  const wavelength = (shift + 0.5) / CAUSTIC.wavelengths;
  const depth = 0.62 + 0.1 * std.sin(caustic.phase * 0.37) + 0.13 * wavelength;
  const land = start.add(bendAt(glass, caustic.phase).mul(unit * depth));
  const warm = std.smoothstep(
    -0.5,
    1.1,
    glass.x + 0.35 * std.sin(glass.y * 2 + caustic.phase * 0.2),
  );
  const stain = std.mix(
    d.vec3f(0.42, 0.72, 1.05),
    d.vec3f(1.4, 0.8, 0.42),
    warm,
  );
  const rim = 1 - std.smoothstep(0.35, 1, std.length(glass.div(RIM)));
  const place = land.div(caustic.size);
  return {
    position: d.vec4f(place.x * 2 - 1, 1 - place.y * 2, 0, 1),
    glass: start,
    tint: spectrumAt(wavelength)
      .mul(stain)
      .mul((rim * 2.4) / CAUSTIC.wavelengths),
  };
});

/** A point is as bright as the piece of glass that sends its light there. */
const raysFragment = tgpu.fragmentFn({
  in: raysVarying,
  out: d.vec4f,
})((input) => {
  "use gpu";
  const across = std.dpdx(input.glass);
  const down = std.dpdy(input.glass);
  const gather =
    std.abs(across.x * down.y - across.y * down.x) *
    CAUSTIC.density *
    CAUSTIC.density;
  return d.vec4f(input.tint.mul(std.min(gather, MOST_LIGHT)), 1);
});

const lightAt = tgpu.fn(
  [d.vec2f],
  d.vec3f,
)((point) => {
  "use gpu";
  return std.textureSampleLevel(
    causticLayout.$.light,
    pageLayout.$.effectContentSampler,
    point.div(causticLayout.$.caustic.size),
    0,
  ).xyz;
});

const brightest = (light: d.v3f) => {
  "use gpu";
  return std.max(light.x, std.max(light.y, light.z));
};

const causticVertex = tgpu.vertexFn({
  in: { vertex: d.builtin.vertexIndex },
  out: { position: d.builtin.position },
})((input) => {
  "use gpu";
  const element = pageLayout.$.effectElements[causticLayout.$.caustic.element];
  return { position: elementQuad(input.vertex, element, 0) };
});

/**
 * The light on the element. One side of each shape stays sharp, and the other
 * scatters into grains. On a dark surface the light adds to the colour. A
 * light surface cannot get brighter, so there the colour deepens where the
 * light gathers.
 */
const causticFragment = tgpu.fragmentFn({
  in: { position: d.builtin.position },
  out: d.vec4f,
})((input) => {
  "use gpu";
  const caustic = causticLayout.$.caustic;
  const element = pageLayout.$.effectElements[caustic.element];
  const unit = caustic.size.y * CAUSTIC.unit;
  const page = fragmentToPage(input.position.xy);
  const scale = targetLayout.$.effectTarget.pixelScale;
  const cover =
    std.saturate(
      0.5 - (effectElementDistance(element, page) + EDGE) * scale.x,
    ) * effectClip(element.scope, page);
  if (cover <= 0) {
    return d.vec4f(0);
  }
  const point = page
    .sub(element.rect.xy)
    .mul(caustic.size.div(std.max(element.rect.zw, d.vec2f(1))));
  const cell = std.floor(point.mul(scale));
  const grain = hash3(d.vec2i(cell));
  const far = grain.x;
  const turn = grain.y * 2 * Math.PI;
  const keep = grain.z;
  const heading = d.vec2f(std.cos(turn), std.sin(turn));

  const drift = d
    .vec2f(0.62, -0.78)
    .mul(far * far * GRAIN_DRIFT)
    .add(heading.mul(far * GRAIN_SPREAD))
    .mul(unit);
  // Five taps, turned by a different angle in each cell, hide the weave of the
  // grid where the light is bright.
  const tap = heading.mul(TAP);
  const tapAcross = d.vec2f(-tap.y, tap.x);
  const sharp = lightAt(point)
    .mul(2)
    .add(lightAt(point.add(tap)))
    .add(lightAt(point.sub(tap)))
    .add(lightAt(point.add(tapAcross)))
    .add(lightAt(point.sub(tapAcross)))
    .div(6);
  let loose = lightAt(point.add(drift));
  loose = loose.div(1 + brightest(loose) * 0.42);
  const down = point.y / (caustic.size.y * CAUSTIC.stage);
  let light = std
    .max(sharp, loose)
    .mul(
      caustic.power *
        (1 - std.smoothstep(0.3, 0.92, down)) *
        (1 -
          std.smoothstep(
            REACH.x,
            REACH.y,
            (caustic.centre.x - point.x) / unit,
          )),
    );
  let energy = brightest(light);
  // Where the light runs out, fewer grains catch it, instead of each one less.
  const caught = std.smoothstep(
    keep - 0.3,
    keep + 0.3,
    1 - std.exp(-energy * 1.5),
  );
  light = light.mul(std.mix(1, caught * 1.45, std.exp(-energy * 0.55) * 0.85));
  energy = brightest(light);

  // Nothing burns or deepens low on the element, where its words are.
  const open = 1 - std.smoothstep(0.38, 0.6, down);
  const glow = caustic.power * std.saturate(1 - down * 1.1);
  const ember =
    0.5 +
    0.5 *
      std.sin((point.x * 1.7 + point.y * 0.9) / unit + caustic.phase * 0.35);

  const deep = light.mul(
    std.mix(0.34, 0.62, std.smoothstep(0.2, 2, energy)) *
      std.mix(0.55, 1, open),
  );
  const burn = d
    .vec3f(0.9, 0.66, 0.78)
    .mul(std.smoothstep(3, 11, energy) * 2.4 * open);
  const night = d
    .vec3f(ember * ember * 0.09, 0, 0.05 + 0.09 * std.saturate(down))
    .mul(glow);
  const added = d.vec3f(1).sub(std.exp(deep.add(burn).add(night).mul(-1)));

  const chroma = light.div(std.max(energy, 1e-3));
  const ink = d
    .vec3f(1)
    .sub(chroma)
    .mul(d.vec3f(0.92, 0.98, 0.62));
  const depth = 1.5 * (1 - std.exp(-energy * 0.55)) * std.mix(0.42, 1, open);
  const day = std.mix(
    d.vec3f(1),
    d.vec3f(0.94 + 0.06 * ember, 0.9, 1),
    glow * 0.7,
  );
  const tint = std.mix(
    std.exp(ink.mul(-depth)).mul(day),
    d.vec3f(1),
    std.smoothstep(9, 24, energy) * 0.92,
  );

  const color = std
    .mix(
      tint.mul(caustic.paper),
      std.mix(caustic.paper, d.vec3f(1), added),
      caustic.dark,
    )
    // Breaks up the bands that 8 bits leave in a slow gradient.
    .add((caustic.power * (keep - 0.5)) / 255);
  const words = contentAt(caustic.element, page);
  const seen = std
    .saturate(color)
    .mul(1 - words.w)
    .add(words.xyz);
  return d.vec4f(effectGrayscale(seen, element.grayscale), 1).mul(cover);
});

/** @internal */
export const causticShader = {
  raysVertex,
  raysFragment,
  vertex: causticVertex,
  fragment: causticFragment,
};
