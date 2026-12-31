import { roleBits } from "./effect-roles.ts";
import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { useEffectRegistration } from "./use-effect-registration.ts";

const CAUSTIC_ROLE = roleBits(["caustic"]);

/**
 * Lets light fall into an element once, when the element arrives, as light
 * falls on a table after it passes through a glass of water: attach the
 * returned `ref` to the element. The light sweeps in over the top of the
 * element from its right side, slows down, and comes to rest after some
 * seconds. It stays until the element leaves. To run it again, mount the
 * element again.
 *
 * The light draws over the element's own fill, inside its rounded edge and
 * under its content, from the content snapshot, so the element needs
 * `data-effect-content`. The light runs out towards the bottom, so put the
 * words there. It needs an area at least 240 px tall. Under reduced
 * motion the light shows at rest. Outside an `EffectLayerProvider`, or without
 * WebGPU, nothing draws, so give the element a still look of its own.
 */
export function useCaustic() {
  return useEffectRegistration(CAUSTIC_ROLE, NO_SETTINGS);
}
