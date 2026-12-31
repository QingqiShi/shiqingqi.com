import { d, tgpu } from "typegpu";
import { EFFECT_GROUP } from "./target-layout.ts";

/**
 * The light on one element. Lengths are CSS px, from the top left of the
 * element.
 *
 * - `element` is its index in `effectElements`.
 * - `centre` is where the middle of the glass is.
 * - `phase` is the clock of the glass, and `power` how far the light is on.
 * - `paper` is the colour of the surface, sRGB-encoded, and `dark` is 1 when
 *   light can brighten it, or 0 when light can only tint it.
 *
 * @internal
 */
export const Caustic = d.struct({
  size: d.vec2f,
  centre: d.vec2f,
  paper: d.vec3f,
  element: d.u32,
  phase: d.f32,
  power: d.f32,
  dark: d.f32,
});

/**
 * The group of the pass that sends the light through the glass.
 *
 * @internal
 */
export const causticRaysLayout = tgpu
  .bindGroupLayout({
    caustic: { uniform: Caustic, visibility: ["vertex", "fragment"] },
  })
  .$idx(EFFECT_GROUP);

/**
 * The group of the pass that draws the light on the element. `light` holds
 * the light that lands on each point of it.
 *
 * @internal
 */
export const causticLayout = tgpu
  .bindGroupLayout({
    caustic: { uniform: Caustic, visibility: ["vertex", "fragment"] },
    light: { texture: d.texture2d(d.f32), visibility: ["fragment"] },
  })
  .$idx(EFFECT_GROUP);
