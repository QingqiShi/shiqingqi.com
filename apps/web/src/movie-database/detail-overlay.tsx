"use client";

import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints, pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { useDialogFocus } from "@tuja/ui/hooks/use-dialog-focus";
import { useEffectOccluder } from "@tuja/ui/hooks/use-effect-occluder";
import { usePortalTarget } from "@tuja/ui/hooks/use-portal-target";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { viewportFill } from "@tuja/ui/primitives/layout.stylex";
import {
  duration,
  easing,
  motionConstants,
  transition,
} from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { controlSize, layer, space } from "@tuja/ui/tokens.stylex";
import { mergeRefs } from "@tuja/ui/utils/merge-refs";
import type { PropsWithChildren, RefObject } from "react";
import { useRef } from "react";
import { createPortal } from "react-dom";
import { RemoveScroll } from "react-remove-scroll";

interface DetailOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  "aria-label": string;
  /**
   * Sets the card's max width from the md breakpoint up: 600px by default,
   * 480px for `narrow`. Below md the card fills the width.
   */
  width?: "default" | "narrow";
  /**
   * Sets the card's max height: `90vh` by default (`85vh` from md up), or
   * `80vh` (`70vh` from md up) for `compact`.
   */
  height?: "default" | "compact";
  /**
   * Hides the built-in close button. Use it when the caller renders its own
   * header with a close control.
   */
  hideCloseButton?: boolean;
  /**
   * Sets how the card handles overflow.
   * - `"scroll"` (default): the entire card scrolls vertically.
   * - `"flex-column"`: the card becomes a flex column with `overflow: hidden`.
   *   The caller must make a child scrollable (for example a body with
   *   `flex: 1; overflow-y: auto`).
   */
  layout?: "scroll" | "flex-column";
  /**
   * Ref of the element to focus when the dialog opens. Defaults to the
   * built-in close button (or the first focusable child when
   * `hideCloseButton` is set).
   */
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function DetailOverlay({
  isOpen,
  onClose,
  "aria-label": ariaLabel,
  width = "default",
  height = "default",
  hideCloseButton = false,
  layout = "scroll",
  initialFocusRef,
  children,
}: PropsWithChildren<DetailOverlayProps>) {
  const portalTarget = usePortalTarget();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const occluderRef = useEffectOccluder({ modal: true });
  // RemoveScroll attaches its own ref to the card container. When it detaches,
  // it calls the ref with null and ignores the cleanup function that the
  // occluder ref returns. mergeRefs runs that cleanup when it gets null.
  const cardContainerRef = mergeRefs(occluderRef);

  useDialogFocus({
    isOpen,
    dialogRef,
    onClose,
    initialFocusRef:
      initialFocusRef ?? (hideCloseButton ? undefined : closeButtonRef),
  });

  if (!isOpen || !portalTarget) {
    return null;
  }

  return createPortal(
    <>
      <div
        css={[viewportFill.absolute, styles.backdrop]}
        onClick={onClose}
        aria-hidden="true"
      />
      <RemoveScroll ref={cardContainerRef} allowPinchZoom forwardProps>
        <div css={[viewportFill.absolute, styles.cardContainer]}>
          <div
            ref={dialogRef}
            css={[
              corner.radius_4,
              styles.card,
              width === "narrow" ? styles.cardNarrow : styles.cardDefault,
              height === "compact"
                ? styles.cardCompact
                : styles.cardTallDefault,
              layout === "flex-column"
                ? styles.cardFlexColumn
                : styles.cardScrollable,
            ]}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
          >
            {!hideCloseButton && (
              <button
                ref={closeButtonRef}
                type="button"
                css={[
                  buttonReset.base,
                  flex.inlineCenter,
                  transition.colors,
                  corner.radius_round,
                  styles.closeButton,
                ]}
                onClick={onClose}
                aria-label={t({ en: "Close", zh: "关闭" })}
              >
                <XIcon weight="bold" aria-hidden="true" />
              </button>
            )}
            {children}
          </div>
        </div>
      </RemoveScroll>
    </>,
    portalTarget,
  );
}

const fadeIn = stylex.keyframes({
  from: { opacity: 0 },
});

const slideUp = stylex.keyframes({
  from: { transform: "translateY(100%)" },
});

const styles = stylex.create({
  backdrop: {
    backgroundColor: color.overlay,
    zIndex: layer.overlay,
    pointerEvents: "all",
    animationName: fadeIn,
    animationDuration: duration._200,
    animationTimingFunction: easing.ease,
    animationFillMode: "backwards",
  },
  cardContainer: {
    zIndex: layer.tooltip,
    pointerEvents: "none",
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    padding: space._2,
    paddingTop: space._8,
    [breakpoints.md]: {
      alignItems: "center",
      padding: space._5,
    },
  },
  card: {
    position: "relative",
    width: "100%",
    backgroundColor: color.card,
    pointerEvents: "all",
    animationName: {
      default: slideUp,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: duration._500,
    animationTimingFunction: easing.spring,
    animationFillMode: "backwards",
  },
  cardDefault: {
    maxWidth: { default: "100%", [breakpoints.md]: "min(600px, 90vw)" },
  },
  cardNarrow: {
    maxWidth: { default: "100%", [breakpoints.md]: "min(480px, 90vw)" },
  },
  cardTallDefault: {
    maxHeight: { default: "90vh", [breakpoints.md]: "85vh" },
  },
  cardCompact: {
    maxHeight: { default: "80vh", [breakpoints.md]: "70vh" },
  },
  cardScrollable: {
    overflow: "hidden",
    overflowY: "auto",
  },
  cardFlexColumn: {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  closeButton: {
    position: "absolute",
    top: space._2,
    right: space._2,
    zIndex: layer.content,
    width: "2rem",
    height: "2rem",
    fontSize: controlSize._5,
    // A dark circle in both themes, so the icon stays legible over any image.
    // On hover it changes to the overlay colour, animated by
    // `transition.colors`.
    backgroundColor: {
      default: "rgba(0, 0, 0, 0.5)",
      ":hover": { default: null, [pointer.canHover]: color.overlay },
    },
    color: color.overlayForeground,
  },
});
