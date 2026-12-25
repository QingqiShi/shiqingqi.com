import { d, tgpu } from "typegpu";
import { EFFECT_GROUP } from "./target-layout.ts";

/**
 * One text of a spectrum: the element it is the content of, and where its
 * threads are in the texture of threads.
 *
 * - `size` is the size of the element in CSS px, and 0 by 0 for no text.
 * - `threads` is where the top-left corner of the element is in the texture of
 *   threads, and how far one CSS px goes along each axis, as shares of the
 *   texture.
 *
 * @internal
 */
export const SpectrumText = d.struct({
  element: d.u32,
  size: d.vec2f,
  threads: d.vec4f,
});

/**
 * One text that waits for its next words, or that turns into them.
 *
 * - `leaving` is the text that shows, and `arriving` the next one.
 * - `paper` is the colour of the surface under the text, and `ink` the colour
 *   of the text, both sRGB-encoded.
 * - `span` is the top and the height of the part of the text that the reader
 *   sees, over which the light passes.
 * - `rest` is how much of its ink the text shows while it waits.
 * - `hunt` is how much the light of the waiting text shows, from 0 to 1.
 * - `since` is the seconds since the text began to turn into the next, or
 *   less than 0 while it waits.
 * - `sweep` is the seconds that the change takes from the first word to the
 *   last.
 *
 * @internal
 */
export const SpectrumInstance = d.struct({
  leaving: SpectrumText,
  arriving: SpectrumText,
  paper: d.vec3f,
  ink: d.vec3f,
  span: d.vec2f,
  rest: d.f32,
  hunt: d.f32,
  since: d.f32,
  sweep: d.f32,
});

/**
 * The group of the pass that makes the threads of each text.
 *
 * @internal
 */
export const spectrumThreadsLayout = tgpu
  .bindGroupLayout({
    spectrums: {
      storage: d.arrayOf(SpectrumInstance),
      visibility: ["vertex", "fragment"],
    },
  })
  .$idx(EFFECT_GROUP);

/**
 * The group of the pass that draws the texts. `threads` holds the threads of
 * each text: its ink drawn out along its lines, a little in the red channel,
 * further in the green one, and furthest in the blue one.
 *
 * @internal
 */
export const spectrumLayout = tgpu
  .bindGroupLayout({
    spectrums: {
      storage: d.arrayOf(SpectrumInstance),
      visibility: ["vertex", "fragment"],
    },
    threads: { texture: d.texture2d(d.f32), visibility: ["fragment"] },
  })
  .$idx(EFFECT_GROUP);
