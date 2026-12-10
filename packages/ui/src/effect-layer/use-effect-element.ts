import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { useEffectRegistration } from "./use-effect-registration.ts";

/**
 * Registers an element on the effect layer with no effect of its own, so
 * that effects can see it and draw around it: attach the returned ref to the
 * element. While it stays attached, the layer measures the element's border
 * box, its corner radii, its `background-color` and how grey `filter:
 * grayscale()` on it and its ancestors makes it, and measures again after
 * each signal that they can have changed, so they follow scrolling, layout
 * shifts, resizes, theme changes, hover, focus and CSS transitions.
 * `?effects=debug` draws what it measured. The element needs a box of its
 * own, so not `display: contents`. While the element or an ancestor has
 * `opacity: 0` or `visibility: hidden`, nobody can see the element, so the
 * layer measures no box and draws nothing for it. Outside an `EffectLayerProvider` the ref
 * does nothing.
 *
 * The effect hooks — `useRipple`, `useDust`, `useDustAttractor`,
 * `useBlackHole` and `useLightBeam` — register their element the same way, so
 * an element with an effect needs no `useEffectElement` as well.
 */
export function useEffectElement() {
  return useEffectRegistration(0, NO_SETTINGS);
}
