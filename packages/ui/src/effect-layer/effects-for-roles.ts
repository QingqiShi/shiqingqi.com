import { blackHoleEffect } from "./black-hole-effect.ts";
import { causticEffect } from "./caustic-effect.ts";
import { dustEffect } from "./dust-effect.ts";
import { EFFECT_ROLES, type EffectRole } from "./effect-roles.ts";
import { liquidEffect } from "./liquid-effect.ts";
import { pondEffect } from "./pond-effect.ts";
import { ringLightEffect } from "./ring-light-effect.ts";
import { rippleEffect } from "./ripple-effect.ts";
import { sliderLiquidEffect } from "./slider-liquid-effect.ts";
import { spectrumEffect } from "./spectrum-effect.ts";
import type { Effect } from "./types.ts";

/**
 * The effect that draws each role; every role needs one. Two roles of one
 * effect, such as the elements that shed particles and the ones that pull
 * them in, name the same effect.
 */
const ROLE_EFFECTS = new Map<EffectRole, Effect>([
  ["ripple", rippleEffect],
  ["rippleAmbient", rippleEffect],
  ["dust", dustEffect],
  ["dustAttractor", dustEffect],
  ["blackHole", blackHoleEffect],
  ["lightBeam", blackHoleEffect],
  ["liquid", liquidEffect],
  ["ringLight", ringLightEffect],
  ["pond", pondEffect],
  ["sliderLiquid", sliderLiquidEffect],
  ["spectrum", spectrumEffect],
  ["caustic", causticEffect],
]);

/**
 * The effects to run for a set of role bits, each once.
 *
 * @internal
 */
export function effectsForRoles(roles: number): Effect[] {
  const effects = new Set<Effect>();
  for (const [bit, role] of EFFECT_ROLES.entries()) {
    const effect = ROLE_EFFECTS.get(role);
    if ((roles & (1 << bit)) !== 0 && effect !== undefined) {
      effects.add(effect);
    }
  }
  return [...effects];
}
