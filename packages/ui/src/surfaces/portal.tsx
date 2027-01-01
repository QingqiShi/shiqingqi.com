"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  EffectAttachmentContext,
  EffectContainedContext,
} from "../effect-layer/effect-attachment-context.ts";
import { VIEWPORT_ATTACHMENT } from "../effect-layer/resolve-attachment.ts";
import { useIsHydrated } from "../hooks/use-is-hydrated.ts";
import { viewportAnchor } from "../primitives/layout.stylex.ts";
import type { StyleProp } from "../types.ts";

interface PortalProps {
  children: ReactNode;
  /**
   * Where the children portal to. `undefined` is `document.body`. `null`
   * renders nothing until the caller has a target. An element takes the
   * children as they are, so it must already be a viewport anchor.
   */
  target: Element | DocumentFragment | null | undefined;
  /**
   * Wraps the children in a `viewportAnchor.fixed` box when they portal to
   * `document.body`, which is not a viewport anchor. Pass the plane of the
   * children as its style: a fixed box is a stacking context, so a plane
   * inside it does not lift them over the page.
   */
  anchorCss?: StyleProp;
}

/**
 * Portals its children to `target` from the first client render after
 * hydration. The server renders nothing, so the first client pass agrees
 * with it. The children are fixed to the viewport, either held by a viewport
 * anchor or fixed themselves. Their effect hooks are therefore on the
 * viewport, even when the portal is inside a box that contains its fixed
 * descendants.
 *
 * @internal
 */
export function Portal({ children, target, anchorCss }: PortalProps) {
  const isHydrated = useIsHydrated();
  if (!isHydrated || target === null) return null;
  const onViewport = (
    <EffectContainedContext value={false}>
      <EffectAttachmentContext value={VIEWPORT_ATTACHMENT}>
        {children}
      </EffectAttachmentContext>
    </EffectContainedContext>
  );
  if (target !== undefined) return createPortal(onViewport, target);
  return createPortal(
    anchorCss === undefined ? (
      onViewport
    ) : (
      <div css={[viewportAnchor.fixed, anchorCss]}>{onViewport}</div>
    ),
    document.body,
  );
}
