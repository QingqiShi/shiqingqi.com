"use client";

import * as stylex from "@stylexjs/stylex";
import type { ReactNode, RefObject } from "react";
import { RemoveScroll } from "react-remove-scroll";
import { color } from "../color.stylex.ts";
import { EffectAttachment } from "../effect-layer/effect-attachment.tsx";
import { useEffectOccluder } from "../effect-layer/use-effect-occluder.ts";
import { useEffectSticky } from "../effect-layer/use-effect-sticky.ts";
import { useScrollRegion } from "../effect-layer/use-scroll-region.ts";
import { mergeRefs } from "../merge-refs.ts";
import {
  duration,
  easing,
  motionConstants,
} from "../primitives/motion.stylex.ts";
import { pageGutter } from "../primitives/page-column.stylex.ts";
import { typeRole } from "../primitives/type.stylex.ts";
import { popoverSurface } from "../surfaces/popover-surface.stylex.ts";
import { ProgressiveBlur } from "../surfaces/progressive-blur.tsx";
import {
  border,
  controlSize,
  layer,
  safeArea,
  space,
} from "../tokens.stylex.ts";
import { menuAnchorTokens } from "./menu-anchor.stylex.ts";
import { MenuPopupRoleContext } from "./menu-popup-role-context.ts";

// Long reach, modest radius: the ramp is gradual, so the blur reads as the
// page losing focus, not a ring.
const BLUR_REACH_PX = 96;
const BLUR_RADIUS_PX = 12;

interface MenuPopupProps {
  anchorRef: RefObject<HTMLDivElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  frameRef: RefObject<HTMLDivElement | null>;
  surfaceRef: RefObject<HTMLDivElement | null>;
  popupRef: RefObject<HTMLDivElement | null>;
  isMenuShown: boolean;
  placement:
    | "topRight"
    | "topLeft"
    | "bottomLeft"
    | "bottomRight"
    | "sheet"
    | "sheetAbove";
  inlineShift: number;
  popupId: string;
  popupRole: "menu" | "group";
  labelledBy: string;
  title: ReactNode;
  menuContent: ReactNode;
  onBackdropClick: () => void;
}

/**
 * The open menu of a `MenuButton`, rendered in a portal outside the page, so
 * it covers the page and its chrome. Its effect hooks read the attachment of
 * the portal, not the attachment around the trigger.
 *
 * @internal
 */
export function MenuPopup({
  anchorRef,
  menuRef,
  frameRef,
  surfaceRef,
  popupRef,
  isMenuShown,
  placement,
  inlineShift,
  popupId,
  popupRole,
  labelledBy,
  title,
  menuContent,
  onBackdropClick,
}: MenuPopupProps) {
  const occluderRef = useEffectOccluder();
  const region = useScrollRegion();
  const { scroller, content } = region;
  const popupRefs = mergeRefs(popupRef, occluderRef, scroller);

  return (
    <div
      ref={anchorRef}
      css={[styles.anchor, isMenuShown && styles.anchorShown]}
    >
      {isMenuShown && (
        <div
          css={styles.backdrop}
          aria-hidden="true"
          onClick={onBackdropClick}
        />
      )}
      <div
        ref={menuRef}
        css={[
          styles.menuContainer,
          styles[placement],
          inlineShift !== 0 && dynamicStyles.inlineShift(inlineShift),
        ]}
        inert={!isMenuShown}
      >
        {/* Wraps the frame, not the container, so corner insets anchor the
              popup's box, not the blur's. isOnPlane=false: a popup covers the
              chrome, so its blur must paint above that chrome, not on the
              shared Blur plane. */}
        <ProgressiveBlur
          reach={BLUR_REACH_PX}
          radius={BLUR_RADIUS_PX}
          isShown={isMenuShown}
          isOnPlane={false}
        >
          {/* The blur's slot hands pointer events back on, so the frame
                switches them off again while closed. */}
          <div
            ref={frameRef}
            css={[styles.frame, !isMenuShown && styles.hidden]}
          >
            <div
              ref={surfaceRef}
              css={[
                popoverSurface.base,
                styles.surface,
                isMenuShown && styles.surfaceShown,
              ]}
            />
            {/* The blur's fixed box lags the compositor by a frame, so the
                  page must not scroll under an open menu. This RemoveScroll
                  also sets the CSS var `HeaderFooterLayout` reads for its own
                  scrollbar compensation. */}
            <RemoveScroll
              ref={popupRefs}
              enabled={isMenuShown}
              allowPinchZoom
              forwardProps
            >
              <div
                id={popupId}
                role={popupRole}
                aria-labelledby={labelledBy}
                css={[
                  popoverSurface.inner,
                  styles.content,
                  isMenuShown && styles.contentShown,
                ]}
              >
                <div ref={content} css={styles.menuBody}>
                  <EffectAttachment value={region}>
                    {/* Hidden: aria-labelledby already names the popup, and
                          a bare node here would be invalid inside
                          role="menu". */}
                    {title && <MenuTitle>{title}</MenuTitle>}
                    <MenuPopupRoleContext value={popupRole}>
                      {menuContent}
                    </MenuPopupRoleContext>
                  </EffectAttachment>
                </div>
              </div>
            </RemoveScroll>
          </div>
        </ProgressiveBlur>
      </div>
    </div>
  );
}

/**
 * The title is in the attachment of the popup, so in a menu that scrolls it
 * sticks to the menu and not to the page.
 */
function MenuTitle({ children }: { children: ReactNode }) {
  const sticky = useEffectSticky();
  const { ref, css } = sticky;
  return (
    <div
      ref={ref}
      css={[
        typeRole.controlCaption,
        styles.menuTitle,
        styles.stickyMenuTitle,
        css,
      ]}
      aria-hidden
    >
      <EffectAttachment value={sticky}>{children}</EffectAttachment>
    </div>
  );
}

const anchorInline = `calc(-1 * ${menuAnchorTokens.inlineSize})`;
const anchorBlock = `calc(-1 * ${menuAnchorTokens.blockSize})`;

const styles = stylex.create({
  // A fixed 0×0 box that `placeMenuAnchor` puts on the trigger. Its z-index
  // is `layer.tooltip`, because a menu can belong to a control in a sheet. It
  // has no inset, because the placement writes `top` and `left`, and a logical
  // inset would over-constrain it in RTL. A closed menu keeps its place while
  // the page scrolls under it, so the box hides once the close has played, and
  // a hit test finds nothing of it.
  anchor: {
    position: "fixed",
    inlineSize: 0,
    blockSize: 0,
    zIndex: layer.tooltip,
    // Portalled content inherits from `<body>`, not from the trigger's context.
    color: color.foreground,
    visibility: "hidden",
    transitionProperty: "visibility",
    transitionDuration: "0s",
    transitionDelay: duration._300,
  },
  anchorShown: {
    visibility: "visible",
    transitionDelay: "0s",
  },
  // Relies on `position: fixed` resolving to the viewport, or to the
  // `SheetBoundary` the menu opens in.
  backdrop: {
    position: "fixed",
    inset: 0,
  },
  menuContainer: {
    position: "absolute",
    // These margins are not for scrolling. They resolve the page gutter and
    // the safe area to pixels, for `inlineShiftIntoView` and `useMenuCap` to
    // read. The gutter tokens hold the left and the right safe-area insets, so
    // they go on the physical sides.
    scrollMarginLeft: pageGutter.inlineStart,
    scrollMarginRight: pageGutter.inlineEnd,
    scrollMarginTop: `calc(${space._3} + ${safeArea.blockStart})`,
    scrollMarginBottom: `calc(${space._3} + env(safe-area-inset-bottom))`,
  },
  // The anchor sits on the inline-start top corner of the trigger, so an
  // inset of minus the trigger's size reaches the trigger's other edge.
  topRight: {
    insetBlockStart: 0,
    insetInlineEnd: anchorInline,
  },
  topLeft: {
    insetBlockStart: 0,
    insetInlineStart: 0,
  },
  bottomLeft: {
    insetBlockEnd: anchorBlock,
    insetInlineStart: 0,
  },
  bottomRight: {
    insetBlockEnd: anchorBlock,
    insetInlineEnd: anchorInline,
  },
  // A menu in `"sheet"` position spans the bar the trigger sits in, a gutter
  // in from each end.
  sheet: {
    insetBlockStart: 0,
    insetInlineStart: pageGutter.inlineStart,
    insetInlineEnd: `calc(${pageGutter.inlineEnd} - ${menuAnchorTokens.inlineSize})`,
  },
  sheetAbove: {
    insetBlockEnd: anchorBlock,
    insetInlineStart: pageGutter.inlineStart,
    insetInlineEnd: `calc(${pageGutter.inlineEnd} - ${menuAnchorTokens.inlineSize})`,
  },
  hidden: {
    pointerEvents: "none",
  },
  // This box is what the morph, the cap, and the blur all measure.
  frame: {
    position: "relative",
  },
  // The only element that animates geometry. It has no children, so the
  // browser lays out and paints one box per frame.
  surface: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    opacity: 0,
  },
  surfaceShown: {
    opacity: 1,
  },
  // Sits at its final size from the start and only fades, so the type never
  // scales. The margin keeps it inside the surface's hairline border, so a
  // sticky title that paints its own background never covers the edge. A menu
  // can be taller than the room on the side it opens into, so it scrolls
  // inside itself. `contain` stops a flick that reaches the end from scrolling
  // the page behind.
  content: {
    position: "relative",
    margin: border.size_1,
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    opacity: 0,
    filter: {
      default: "blur(5px)",
      [motionConstants.REDUCED_MOTION]: "none",
    },
    transitionProperty: {
      default: "opacity, filter",
      [motionConstants.REDUCED_MOTION]: "opacity",
    },
    transitionTimingFunction: {
      default: easing.easeOut,
      [motionConstants.REDUCED_MOTION]: easing.easeInOut,
    },
    transitionDuration: {
      default: duration._100,
      [motionConstants.REDUCED_MOTION]: duration._150,
    },
  },
  contentShown: {
    opacity: 1,
    filter: {
      default: "blur(0px)",
      [motionConstants.REDUCED_MOTION]: "none",
    },
    transitionDuration: {
      default: duration._200,
      [motionConstants.REDUCED_MOTION]: duration._150,
    },
    // The delay lets the surface grow first.
    transitionDelay: {
      default: duration._100,
      [motionConstants.REDUCED_MOTION]: "0s",
    },
  },
  menuTitle: {
    paddingBlockStart: controlSize._2,
    paddingBlockEnd: controlSize._1,
    paddingInline: controlSize._3,
    color: color.mutedForeground,
  },
  // The z-index is required: a `Button`'s resting `transform` and `filter`
  // make every button its own stacking context, which would otherwise paint
  // over this heading as the buttons scroll past. This is the plane of the
  // stuck title. The css of `useEffectSticky` comes after it.
  stickyMenuTitle: {
    position: "sticky",
    insetBlockStart: 0,
    backgroundColor: color.popover,
    zIndex: layer.raised,
  },
  // A menu is a Scroll region of the effect layer, and this box holds its
  // <canvas> elements. The stuck title rises over them.
  menuBody: {
    position: "relative",
  },
});

// A margin, not a transform, because a transform on an ancestor would move and
// clip the blur's fixed box. The rect that the shift is measured from is
// physical, so the margins are physical too. One of the two insets is auto, so
// only the margin on the anchored side moves the menu.
const dynamicStyles = stylex.create({
  inlineShift: (shift: number) => ({
    marginLeft: `${String(shift)}px`,
    marginRight: `${String(-shift)}px`,
  }),
});
