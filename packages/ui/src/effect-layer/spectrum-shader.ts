import { d, std, tgpu } from "typegpu";
import { contentAt } from "./content-at.ts";
import { effectClip } from "./effect-clip.ts";
import { effectGrayscale } from "./effect-element-distance.ts";
import {
  fragmentToPage,
  instancedQuadIn,
  instancedQuadVarying,
  pageToClip,
  stripCorner,
} from "./element-quad.ts";
import { pageLayout } from "./page-layout.ts";
import {
  SpectrumInstance,
  SpectrumText,
  spectrumLayout,
  spectrumThreadsLayout,
} from "./spectrum-layout.ts";
import { SPECTRUM, SPECTRUM_LIFT, SPECTRUM_PAD } from "./spectrum.ts";

/** How many wavelengths the ink is made of. */
const WAVELENGTHS = 16;

const bell = (off: number) => Math.exp(-off * off);

/** Each wavelength, from 0 (long) to 1 (short), with the red, green and blue that the eye sees in it. */
const SEEN = Array.from({ length: WAVELENGTHS }, (_, index) => {
  const length = (index + 0.5) / WAVELENGTHS;
  return [
    bell((length - 0.14) / 0.2) + 0.22 * bell((length - 1) / 0.1),
    bell((length - 0.5) / 0.19),
    bell((length - 0.85) / 0.2),
  ] as const;
});
const TOTAL = [0, 1, 2].map((channel) =>
  SEEN.reduce((sum, seen) => sum + seen[channel], 0),
);
/** The share of each wavelength in each channel. */
const spectrumOf = tgpu.const(
  d.arrayOf(d.vec3f, WAVELENGTHS),
  SEEN.map(([red, green, blue]) =>
    d.vec3f(red / TOTAL[0], green / TOTAL[1], blue / TOTAL[2]),
  ),
);
/** How far the threads of a word travel as it leaves, in CSS px. */
const REACH = 18;
/** How far each channel of the threads draws the ink out: the standard deviation, in CSS px. */
const FINE = 2;
const MIDDLE = 6.5;
const WIDE = 18.5;
const FINE_TAPS = 12;
const FINE_STEP = 0.5;
const WIDE_TAPS = 28;
const WIDE_STEP = 2;
/** The luminance of each channel. */
const LIGHTNESS = d.vec3f(0.2126, 0.7152, 0.0722);
/** The seconds in which the light passes over a waiting text. */
const PASS = 2.8;
/** How much a last line with no words to turn into leaves before the others. */
const SPARE_LEAD = 0.75;

const hash = tgpu.fn(
  [d.vec2f],
  d.f32,
)((point) => {
  "use gpu";
  const seed = std.fract(point.xyx.mul(0.1031));
  const mixed = seed.add(std.dot(seed, seed.yzx.add(33.33)));
  return std.fract((mixed.x + mixed.y) * mixed.z);
});

const slopeOf = tgpu.fn(
  [d.vec2f, d.vec2f],
  d.f32,
)((cell, offset) => {
  "use gpu";
  const angle = hash(cell) * 2 * Math.PI;
  return std.dot(d.vec2f(std.cos(angle), std.sin(angle)), offset);
});

/**
 * Gradient noise around 0.5. The grid is turned, so that no column of a text
 * lies along it.
 */
const noise = tgpu.fn(
  [d.vec2f],
  d.f32,
)((point) => {
  "use gpu";
  const turned = d.vec2f(
    0.8 * point.x - 0.6 * point.y,
    0.6 * point.x + 0.8 * point.y,
  );
  const cell = std.floor(turned);
  const at = turned.sub(cell);
  const ease = at
    .mul(at)
    .mul(at)
    .mul(at.mul(at.mul(6).sub(15)).add(10));
  const right = d.vec2f(1, 0);
  const down = d.vec2f(0, 1);
  const both = d.vec2f(1, 1);
  return (
    0.5 +
    0.72 *
      std.mix(
        std.mix(
          slopeOf(cell, at),
          slopeOf(cell.add(right), at.sub(right)),
          ease.x,
        ),
        std.mix(
          slopeOf(cell.add(down), at.sub(down)),
          slopeOf(cell.add(both), at.sub(both)),
          ease.x,
        ),
        ease.y,
      )
  );
});

/**
 * The ink of a text at a point of its element, from 0 to 1: how far its
 * content takes the paper to the colour of the ink. A fill in the text, such
 * as that of a piece of code, is then a little ink, and a muted word less
 * than a plain one.
 */
const inkOf = tgpu.fn(
  [d.vec4f, d.vec3f, d.vec3f],
  d.f32,
)((content, paper, ink) => {
  "use gpu";
  const reach = ink.sub(paper);
  return std.saturate(
    std.dot(content.xyz.sub(paper.mul(content.w)), reach) /
      std.max(std.dot(reach, reach), 1e-3),
  );
});

const contentOf = tgpu.fn(
  [SpectrumText, d.vec2f],
  d.vec4f,
)((text, point) => {
  "use gpu";
  if (
    point.x < 0 ||
    point.y < 0 ||
    point.x > text.size.x ||
    point.y > text.size.y
  ) {
    return d.vec4f(0);
  }
  const element = pageLayout.$.effectElements[text.element];
  return contentAt(text.element, element.rect.xy.add(point));
});

const threadsVarying = {
  ...instancedQuadVarying,
  point: d.vec2f,
};

/** Two quads for each instance: the text that leaves, then the next one. */
const threadsVertex = tgpu.vertexFn({
  in: instancedQuadIn,
  out: threadsVarying,
})((input) => {
  "use gpu";
  const spectrum = spectrumThreadsLayout.$.spectrums[input.instance >>> 1];
  let text = SpectrumText(spectrum.leaving);
  if ((input.instance & 1) === 1) {
    text = SpectrumText(spectrum.arriving);
  }
  const point = stripCorner(input.vertex)
    .mul(text.size.add(d.vec2f(2 * SPECTRUM_PAD, 0)))
    .sub(d.vec2f(SPECTRUM_PAD, 0));
  const place = text.threads.xy.add(point.mul(text.threads.zw));
  return {
    position: d.vec4f(place.x * 2 - 1, 1 - place.y * 2, 0, 1),
    instance: input.instance,
    point,
  };
});

/** Draws the ink of a text out along its lines, at three lengths. */
const threadsFragment = tgpu.fragmentFn({
  in: threadsVarying,
  out: d.vec4f,
})((input) => {
  "use gpu";
  const spectrum = spectrumThreadsLayout.$.spectrums[input.instance >>> 1];
  let text = SpectrumText(spectrum.leaving);
  if ((input.instance & 1) === 1) {
    text = SpectrumText(spectrum.arriving);
  }
  let fine = d.f32(0);
  let fineShare = d.f32(0);
  for (let tap = -FINE_TAPS; tap <= FINE_TAPS; tap += 1) {
    const away = d.f32(tap) * FINE_STEP;
    const share = std.exp((-away * away) / (2 * FINE * FINE));
    fine +=
      share *
      inkOf(
        contentOf(text, input.point.add(d.vec2f(away, 0))),
        spectrum.paper,
        spectrum.ink,
      );
    fineShare += share;
  }
  let far = d.vec2f(0);
  let farShare = d.vec2f(0);
  for (let tap = -WIDE_TAPS; tap <= WIDE_TAPS; tap += 1) {
    const away = d.f32(tap) * WIDE_STEP;
    const share = d.vec2f(
      std.exp((-away * away) / (2 * MIDDLE * MIDDLE)),
      std.exp((-away * away) / (2 * WIDE * WIDE)),
    );
    far = far.add(
      share.mul(
        inkOf(
          contentOf(text, input.point.add(d.vec2f(away, 0))),
          spectrum.paper,
          spectrum.ink,
        ),
      ),
    );
    farShare = farShare.add(share);
  }
  return d.vec4f(fine / fineShare, far.div(farShare), 1);
});

/** The ink of a text at a point, drawn out by `level`, from 0 (letters) to 3 (long threads). */
const inkAt = tgpu.fn(
  [SpectrumText, d.vec3f, d.vec3f, d.vec2f, d.f32],
  d.f32,
)((text, paper, ink, point, level) => {
  "use gpu";
  if (
    point.y < 0 ||
    point.y > text.size.y ||
    point.x < -SPECTRUM_PAD ||
    point.x > text.size.x + SPECTRUM_PAD
  ) {
    return d.f32(0);
  }
  const drawn = std.textureSampleLevel(
    spectrumLayout.$.threads,
    pageLayout.$.effectContentSampler,
    text.threads.xy.add(point.mul(text.threads.zw)),
    0,
  );
  if (level >= 2) {
    return std.mix(drawn.y, drawn.z, level - 2);
  }
  if (level >= 1) {
    return std.mix(drawn.x, drawn.y, level - 1);
  }
  return std.mix(inkOf(contentOf(text, point), paper, ink), drawn.x, level);
});

const spectrumVertex = tgpu.vertexFn({
  in: instancedQuadIn,
  out: instancedQuadVarying,
})((input) => {
  "use gpu";
  const spectrum = spectrumLayout.$.spectrums[input.instance];
  const element = pageLayout.$.effectElements[spectrum.leaving.element];
  const pad = d.vec2f(SPECTRUM_PAD, SPECTRUM_LIFT);
  const size = std.max(spectrum.leaving.size, spectrum.arriving.size);
  return {
    position: pageToClip(
      element.rect.xy
        .sub(pad)
        .add(stripCorner(input.vertex).mul(size.add(pad.mul(2)))),
    ),
    instance: input.instance,
  };
});

/** How far along the text a point is, from 0 at the first word that shows to 1 at the last. */
const alongOf = tgpu.fn(
  [SpectrumInstance, d.vec2f],
  d.f32,
)((spectrum, point) => {
  "use gpu";
  const lean = 0.42;
  return std.saturate(
    (point.y - spectrum.span.x + lean * point.x) /
      (spectrum.span.y + lean * spectrum.leaving.size.x),
  );
});

/**
 * The colour that covers the page, with one alpha for the three channels, so
 * that `seen` shows over `paper`.
 */
const over = tgpu.fn(
  [d.vec3f, d.vec3f],
  d.vec4f,
)((seen, paper) => {
  "use gpu";
  const need = std.max(
    paper.sub(seen).div(std.max(paper, d.vec3f(1e-3))),
    seen.sub(paper).div(std.max(d.vec3f(1).sub(paper), d.vec3f(1e-3))),
  );
  const alpha = std.saturate(std.max(need.x, std.max(need.y, need.z)));
  const color = std.saturate(seen.sub(paper.mul(1 - alpha)));
  return d.vec4f(std.min(color, d.vec3f(alpha)), alpha);
});

/**
 * The text at a pixel. Its ink is all wavelengths in register, and it shows as
 * the text does. Where wavelengths are out of register, in time or in place,
 * they show as colours.
 *
 * - While the text waits, a light passes over it. The letters stay whole, and
 *   the light takes one wavelength after another out of them and draws a few
 *   threads from it.
 * - When the next words are there, each word is drawn out along its line into
 *   threads, long wavelengths first. The threads of the two texts look the
 *   same, so there the one takes the place of the other, and the threads draw
 *   in to the next words.
 */
const spectrumFragment = tgpu.fragmentFn({
  in: instancedQuadVarying,
  out: d.vec4f,
})((input) => {
  "use gpu";
  const spectrum = spectrumLayout.$.spectrums[input.instance];
  const element = pageLayout.$.effectElements[spectrum.leaving.element];
  const page = fragmentToPage(input.position.xy);
  const point = page.sub(element.rect.xy);
  const time = pageLayout.$.effectPage.seconds;
  const paper = d.vec3f(spectrum.paper);
  const ink = d.vec3f(spectrum.ink);
  const clip = effectClip(element.scope, page);
  if (clip <= 0) {
    return d.vec4f(0);
  }

  let along =
    alongOf(spectrum, point) +
    (noise(point.mul(0.011).add(time * 0.12)) - 0.5) * 0.16;
  const light = std.fract(time / PASS) * 1.6 - 0.3;
  const near = (along - light) / 0.17;
  const hunt = spectrum.hunt * std.exp(-near * near);
  const waits = spectrum.since < 0;
  if (!waits) {
    const spare = std.smoothstep(
      spectrum.arriving.size.y - 4,
      spectrum.arriving.size.y + 8,
      point.y,
    );
    along *= 1 - SPARE_LEAD * spare;
  }
  // How much of the ink the text shows, with the light on it.
  const quiet = std.mix(spectrum.rest, 1, hunt);

  let shades = d.vec3f(0);
  // How far the words are from both texts, and how far the next one has come.
  let moved = d.f32(0);
  let come = d.f32(0);
  const turned = spectrum.since - std.saturate(along) * spectrum.sweep;
  let resting = SpectrumText(spectrum.leaving);
  let rests = waits && hunt < 0.02;
  if (!waits) {
    const isOver =
      turned - (1 - 0.5 / WAVELENGTHS) * SPECTRUM.fan >= SPECTRUM.melt;
    rests = isOver || turned <= (0.5 / WAVELENGTHS) * SPECTRUM.fan;
    if (isOver) {
      resting = SpectrumText(spectrum.arriving);
    }
  }
  if (rests) {
    const words = contentOf(resting, point).mul(quiet);
    return d
      .vec4f(effectGrayscale(words.xyz, element.grayscale), words.w)
      .mul(clip);
  }
  for (let index = 0; index < WAVELENGTHS; index += 1) {
    const wavelength = (d.f32(index) + 0.5) / WAVELENGTHS;
    const seen = spectrumOf.$[index];
    if (waits) {
      const passes = (along - light - (0.5 - wavelength) * 0.2) / 0.1;
      const taken = spectrum.hunt * std.exp(-passes * passes);
      const whole = inkOf(
        contentOf(
          spectrum.leaving,
          point.sub(d.vec2f(hunt * (wavelength - 0.5) * 1.5, 0)),
        ),
        paper,
        ink,
      );
      const waves =
        (noise(
          d.vec2f(
            point.x * 0.012 - time * 0.7,
            point.y * 0.02 + wavelength * 0.6,
          ),
        ) -
          0.5) *
        SPECTRUM_LIFT *
        hunt;
      const drawn = point.add(d.vec2f(0, waves));
      const grain = std.saturate(
        noise(
          d.vec2f(
            drawn.x * 0.014 - time * 1.2,
            drawn.y * 0.62 + wavelength * 1.7,
          ),
        ) * 1.15,
      );
      const strength =
        whole * (1 - 0.62 * taken) +
        inkAt(
          spectrum.leaving,
          paper,
          ink,
          drawn.sub(d.vec2f(9 * hunt, 0)),
          2.3,
        ) *
          std.pow(grain, 3) *
          1.8 *
          hunt;
      shades = shades.add(seen.mul(strength));
      moved = hunt;
    } else {
      const at = std.saturate(
        (turned - wavelength * SPECTRUM.fan) / SPECTRUM.melt,
      );
      const thread =
        std.smoothstep(0, 0.42, at) * (1 - std.smoothstep(0.5, 1, at));
      const wave =
        (noise(
          d.vec2f(
            point.x * 0.0085 - spectrum.since * 0.9,
            point.y * 0.013 + wavelength * 0.55,
          ),
        ) -
          0.5) *
        2;
      const drawn = point.add(d.vec2f(0, wave * SPECTRUM_LIFT * thread));
      const grain = std.saturate(
        noise(
          d.vec2f(
            drawn.x * 0.012 - spectrum.since * 1.4,
            drawn.y * 0.62 + wavelength * 3.1,
          ),
        ) * 1.15,
      );
      const fibre = std.mix(1, std.pow(grain, 2.6) * 4.6, thread * 0.92);
      const swap = std.smoothstep(0.4, 0.6, at);
      const level = 3 * thread;
      let leaving = d.f32(0);
      let coming = d.f32(0);
      if (swap < 1) {
        leaving = inkAt(
          spectrum.leaving,
          paper,
          ink,
          drawn.sub(d.vec2f(REACH * at * at, 0)),
          level,
        );
      }
      if (swap > 0) {
        coming = inkAt(
          spectrum.arriving,
          paper,
          ink,
          drawn.add(d.vec2f(REACH * (1 - at) * (1 - at), 0)),
          level,
        );
      }
      shades = shades.add(seen.mul(std.mix(leaving, coming, swap) * fibre));
      moved += std.smoothstep(0, 0.2, thread) / WAVELENGTHS;
      come += swap / WAVELENGTHS;
    }
  }

  shades = std.clamp(shades, d.vec3f(0), d.vec3f(1.2));
  const most = std.max(shades.x, std.max(shades.y, shades.z));
  const least = std.min(shades.x, std.min(shades.y, shades.z));
  const apart = std.select(
    0,
    (most - least) / std.max(most, 1e-4),
    most > 1e-4,
  );
  // The black that the channels share leaves where colours show, and the
  // colours take over its contrast with the page.
  const before = std.dot(std.saturate(shades), LIGHTNESS);
  shades = std.saturate(
    shades
      .sub(d.vec3f(least * std.smoothstep(0.03, 0.42, apart)))
      .mul(1 + 0.2 * apart),
  );
  const dark = std.dot(paper, LIGHTNESS) < 0.5;
  let keep = std.select(d.f32(0.25), d.f32(0.6), dark);
  if (waits) {
    keep = 0.9;
  }
  shades = std.saturate(
    shades.add(d.vec3f(std.max(before * keep - std.dot(shades, LIGHTNESS), 0))),
  );
  shades = shades.mul(quiet);
  const full = std.mix(ink, std.select(d.vec3f(0), d.vec3f(1), dark), apart);
  const shown = over(std.mix(paper, full, shades), paper);
  // Words at rest show as the page draws them, each in its own colour.
  const still = std
    .mix(
      contentOf(spectrum.leaving, point),
      contentOf(spectrum.arriving, point),
      come,
    )
    .mul(quiet);
  const color = std.mix(still, shown, std.smoothstep(0, 0.35, moved));
  return d
    .vec4f(effectGrayscale(color.xyz, element.grayscale), color.w)
    .mul(clip);
});

/** @internal */
export const spectrumShader = {
  threadsVertex,
  threadsFragment,
  vertex: spectrumVertex,
  fragment: spectrumFragment,
};
