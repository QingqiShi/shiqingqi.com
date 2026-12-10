import { dustColor, packColor } from "./dust-color.ts";
import type { DustElement } from "./dust-layout.ts";
import { roleBits } from "./effect-roles.ts";
import {
  EFFECT_SETTING_DEFAULTS,
  finiteOr,
} from "./effect-setting-defaults.ts";
import type { EffectElementRecord, EffectInput } from "./types.ts";

/**
 * The role bits of an element that sheds dust, and of an dust attractor.
 *
 * @internal
 */
export const DUST = roleBits(["dust"]);
/** @internal */
export const DUST_ATTRACTOR = roleBits(["dustAttractor"]);
/**
 * The pull of an dust attractor starts to fade at this share of its reach,
 * and stops at its reach.
 *
 * @internal
 */
export const DUST_ATTRACTOR_FALLOFF = 0.55;
const PARTICLE_OPACITY = { light: 0.9, dark: 1 } as const;

/**
 * `dustElements[index]` for an element of `EffectFrame.elements`, in a scope
 * that draws over a dark backdrop or a light one. With `colored` false, its
 * dust has no colour. With `onViewport`, its dust stays on the viewport.
 *
 * @internal
 */
export function dustElementValue(
  { roles, fill, settings }: EffectElementRecord,
  dark: boolean,
  colored: boolean,
  onViewport: boolean,
): EffectInput<typeof DustElement> {
  const opacity = dark ? PARTICLE_OPACITY.dark : PARTICLE_OPACITY.light;
  const isAttractor = (roles & DUST_ATTRACTOR) !== 0;
  const attractor = settings.dustAttractor;
  return {
    color:
      (roles & DUST) === 0 || !colored
        ? 0
        : packColor([...dustColor(fill, dark), opacity]),
    reach: isAttractor
      ? Math.max(
          0,
          finiteOr(
            attractor?.reach,
            EFFECT_SETTING_DEFAULTS.dustAttractor.reach,
          ),
        )
      : 0,
    pull: isAttractor
      ? Math.max(
          0,
          finiteOr(
            attractor?.strength,
            EFFECT_SETTING_DEFAULTS.dustAttractor.strength,
          ),
        )
      : 0,
    dark: dark ? 1 : 0,
    onViewport: onViewport ? 1 : 0,
  };
}

/**
 * The still motes drawn around each element that sheds dust under reduced
 * motion.
 *
 * @internal
 */
export const DUST_MOTES_PER_ELEMENT = 28;

/**
 * The vertices of each quad: two triangles of a triangle list, six vertices
 * in a row. One draw of many small quads is cheaper than as many instances.
 *
 * @internal
 */
export const DUST_QUAD_VERTICES = 6;

/** @internal */
export const DUST_WORKGROUP_SIZE = 64;
