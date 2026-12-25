import { roleBits } from "./effect-roles.ts";
import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { useEffectRegistration } from "./use-effect-registration.ts";

const SPECTRUM_ROLE = roleBits(["spectrum"]);

/**
 * Registers an element whose text waits for its next words, or turns into
 * them, as `spectrumRuns` tells. The element needs `data-effect-content`, and
 * it hides its children with `filter: opacity(0)` while it has
 * `data-effect-content-drawn`.
 *
 * @internal
 */
export function useSpectrum() {
  return useEffectRegistration(SPECTRUM_ROLE, NO_SETTINGS);
}
