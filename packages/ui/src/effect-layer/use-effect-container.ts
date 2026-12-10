import { useState, type RefCallback } from "react";
import { allocateScope } from "./effect-scope-context.ts";
import { NO_SETTINGS } from "./effect-setting-defaults.ts";
import { useEffectRegistration } from "./use-effect-registration.ts";

/**
 * An Effect container as `useEffectContainer` returns it: the ref for the
 * container element, which also carries the scope it holds, for
 * `EffectContainer`.
 */
export type EffectContainerRef = RefCallback<Element> & {
  /** @internal */
  readonly scope: number;
};

/**
 * Makes an element an Effect container, which keeps the effects inside it
 * apart from the rest of the page. Attach the returned ref to the element,
 * and wrap its content in `<EffectContainer value={ref}>` with the same ref.
 * Effect hooks below that `EffectContainer` in the React tree are in the
 * container's scope, even when their element is portalled out. Effects act
 * only between elements of one scope, and nothing crosses the container's
 * edge. They draw on the effect layer, clipped to the container's border box
 * and to each Effect container around it, and only once the container is
 * measured. When the container's `background-color` is less than half
 * opaque, colours are read from the next container out, or from the page.
 * Seen from outside, the container is a registered element. Effect hooks on
 * the container itself, merged with `mergeRefs`, act in the scope around
 * it.
 *
 * The container needs a box of its own, so not `display: contents`. A
 * container that scrolls its own content must also be a Scroll region
 * (`useScrollRegion`): the clip stays on the container's box, and the
 * effects move with the content. Under a CSS transform or scale the clip
 * and the effects draw at the unscaled size. Outside an
 * `EffectLayerProvider` the ref does nothing.
 */
export function useEffectContainer(): EffectContainerRef {
  const [scope] = useState(allocateScope);
  const register = useEffectRegistration(0, NO_SETTINGS, scope);
  return containerRef(register, scope);
}

function containerRef(
  register: RefCallback<Element>,
  scope: number,
): EffectContainerRef {
  return Object.assign((element: Element | null) => register(element), {
    scope,
  });
}
