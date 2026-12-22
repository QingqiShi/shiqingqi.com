import * as stylex from "@stylexjs/stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { border, safeArea, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { firstSeat } from "./desk-rows.ts";
import { officeStage, officeStageTokens } from "./office-stage.stylex.ts";

/** How wide the scene is drawn, in a box as wide as the picture. */
const SCENE_INLINE_SIZE = "min(100%, 30rem)";
/** How far the bubble hangs over the lower edge of the office. */
const OVERLAP = "1.25rem";
/** The most room that the bubble and the buttons take under the picture, clear of its round corners. */
const UNDER_PICTURE = "min(36rem, 100% - 2rem)";

const styles = stylex.create({
  // On a phone the office covers the gutters and the padding that a
  // `NavigationStack` puts over its content. The wall runs up behind the
  // status bar, and the window and the whiteboard hang below it.
  picture: {
    overflow: "hidden",
    marginBlockStart: {
      default: `calc(-1 * (${space._4} + ${safeArea.blockStart}))`,
      [officeStage.framed]: 0,
    },
    paddingBlockStart: {
      default: safeArea.blockStart,
      [officeStage.framed]: 0,
    },
    borderRadius: { default: 0, [officeStage.framed]: border.radius_4 },
    cornerShape: "squircle",
  },
  acrossGutters: {
    marginInlineStart: {
      default: `calc(-1 * ${pageGutter.inlineStart})`,
      [officeStage.framed]: 0,
    },
    marginInlineEnd: {
      default: `calc(-1 * ${pageGutter.inlineEnd})`,
      [officeStage.framed]: 0,
    },
  },
  // Floor for the bubble to hang over, so that it covers nothing in the scene.
  floor: {
    paddingBlockEnd: `calc(${OVERLAP} + ${officeStage.tail})`,
  },
  scene: {
    inlineSize: SCENE_INLINE_SIZE,
    marginInline: "auto",
  },
  // As wide as the picture, so that the manager is at the same place in both.
  // The tail of the bubble takes its place from this box.
  bubble: {
    position: "relative",
    marginBlockStart: `calc(-1 * ${OVERLAP})`,
    paddingInlineStart: {
      default: pageGutter.inlineStart,
      [officeStage.framed]: 0,
    },
    paddingInlineEnd: {
      default: pageGutter.inlineEnd,
      [officeStage.framed]: 0,
    },
  },
  manager: (seat: string) => ({
    [officeStageTokens.managerX]: `calc(50% + ${SCENE_INLINE_SIZE} * ${seat})`,
  }),
  underPicture: {
    inlineSize: "100%",
    maxInlineSize: { default: null, [officeStage.framed]: UNDER_PICTURE },
    marginInline: "auto",
  },
});

/**
 * The office at the top of the manager's page, edge to edge on a phone. The
 * scene in it draws its wall and floor past its own edges (`RoomBackdrop`).
 * The bubble hangs over its lower edge and points at the manager, who sits at
 * the first desk.
 */
export function OfficeStage({
  desks = 1,
  bubble,
  under,
  children,
}: {
  /** How many desks the scene has. */
  desks?: number;
  /** What the manager says: a `SpeechBubble` or its skeleton. */
  bubble?: ReactNode;
  /** What stands under the bubble, as wide as the bubble. */
  under?: ReactNode;
  /** The scene. */
  children: ReactNode;
}) {
  return (
    <div css={stack.item}>
      <div css={stack.text}>
        <div
          css={[
            styles.picture,
            styles.acrossGutters,
            bubble !== undefined && styles.floor,
          ]}
        >
          <div css={styles.scene}>{children}</div>
        </div>
        {bubble === undefined ? null : (
          <div
            css={[
              styles.acrossGutters,
              styles.bubble,
              styles.manager(String(firstSeat(desks))),
            ]}
          >
            <div css={styles.underPicture}>{bubble}</div>
          </div>
        )}
      </div>
      {under === undefined ? null : (
        <div css={[stack.item, styles.underPicture]}>{under}</div>
      )}
    </div>
  );
}
