import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { useEffectRegistration } from "./use-effect-registration.ts";

interface EffectOccluderOptions {
  /**
   * The occluder locks the page under it, as a sheet or a modal dialog does.
   * While it has a box, the effect layer also takes away the `<canvas>`
   * elements of the page and of each Scroll region outside every modal
   * occluder, to free their memory. Their elements keep their state, and their
   * effects show again when the occluder goes.
   *
   * @default false
   */
  readonly modal?: boolean;
}

/**
 * Makes an element an occluder: attach the returned ref to an element
 * that shows over the page, such as a sheet, a menu or a dialog. While the
 * element has a box, the effect layer draws nothing for each registered
 * element that the box overlaps and that is not inside the element, so that
 * no effect shows over it. An occluder on the viewport attachment, such as a
 * toast, leaves the effects that scroll with the page, except dust: it already
 * shows over them. The layer measures the box like that of a
 * registered element, so an occluder with `opacity: 0` or `visibility: hidden`
 * has no box and hides nothing. Use `{ modal: true }` for an occluder that
 * locks the page. Outside an `EffectLayerProvider` the ref does nothing.
 */
export function useEffectOccluder({
  modal = false,
}: EffectOccluderOptions = {}) {
  return useEffectRegistration(0, NO_SETTINGS, null, true, modal);
}
