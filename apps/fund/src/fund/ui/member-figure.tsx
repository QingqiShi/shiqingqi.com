import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { FitText } from "./fit-text.tsx";
import { MemberSprite } from "./member-sprite.tsx";
import {
  BUBBLE_HEIGHT,
  BUBBLE_WIDTH,
  HandMark,
  RoomBubble,
} from "./room-bubble.tsx";
import type { RoomMember } from "./room-members.ts";

/** The size of a sprite cell in the room's units. */
const CELL = 3;
const BODY_HEIGHT = 12 * CELL;
/** How far a member's bubble starts right of its middle. */
const BUBBLE_GAP = 16;
/** How far above its feet a message reaches a member. */
export const HEAD_Y = -44;
/** Where a member's name stands under its feet, and the line of what it does under that. */
export const NAME_DY = 30;
export const DOING_DY = 15;

const styles = stylex.create({
  name: {
    fill: color.mutedForeground,
  },
  doing: {
    fill: color.successText,
    fontWeight: font.weight_6,
  },
});

/**
 * A member with its feet at (x, 0): its sprite, then what stands in front of
 * it (`front`, such as a desk), then its bubble or its raised hand on the
 * side the scene gives.
 */
export function MemberFigure({
  member,
  x,
  side,
  nowKey,
  front,
}: {
  member: RoomMember;
  x: number;
  side: "left" | "right";
  nowKey: string;
  front?: ReactNode;
}) {
  const bubbleY = -BODY_HEIGHT - 3 - BUBBLE_HEIGHT;
  return (
    <>
      <g
        transform={`translate(${String(x - 8 * CELL)} 0) scale(${String(CELL)})`}
      >
        <MemberSprite
          look={member.look}
          pose={member.pose}
          phase={member.phase}
          hop={member.hop}
          hopKey={nowKey}
        />
      </g>
      {front}
      {member.bubble === null ? null : (
        <RoomBubble
          kind={member.bubble}
          x={side === "right" ? x + BUBBLE_GAP : x - BUBBLE_GAP - BUBBLE_WIDTH}
          y={bubbleY}
          side={side}
          phase={member.phase}
        />
      )}
      {member.hand ? <HandMark x={x + 25} y={bubbleY - 7} /> : null}
    </>
  );
}

/** A member's short name, and under it in green what it does while in a turn. */
export function MemberCaption({
  member,
  x,
  y,
  maxWidth,
}: {
  member: RoomMember;
  x: number;
  /** The baseline of the name. */
  y: number;
  maxWidth: number;
}) {
  return (
    <>
      <FitText
        x={x}
        y={y}
        maxWidth={maxWidth}
        css={[typeRole.caption, styles.name]}
      >
        {member.label}
      </FitText>
      {member.doing === null ? null : (
        <FitText
          x={x}
          y={y + DOING_DY}
          maxWidth={maxWidth}
          css={[typeRole.caption, styles.doing]}
        >
          {member.doing}
        </FitText>
      )}
    </>
  );
}
