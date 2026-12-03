import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import { FitText } from "./fit-text.tsx";
import { BODY_BOX, MemberSprite } from "./member-sprite.tsx";
import { overBox, type Box } from "./over-box.ts";
import {
  BUBBLE_BOX,
  BUBBLE_HEIGHT,
  HAND_MARK_BOX,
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

/** Where a member stands in the room: its feet, and the size of its sprite. */
interface Stand {
  member: RoomMember;
  x: number;
  y: number;
  scale?: number;
  /** The room that it stands in. */
  room: Box;
}

/** A member's sprite with its feet at (x, y). */
export function MemberFigure({
  member,
  x,
  y,
  scale = 1,
  room,
  nowKey,
}: Stand & { nowKey: string }) {
  const cell = CELL * scale;
  return (
    <div
      css={overBox(
        {
          x: x - (BODY_BOX.width / 2) * cell,
          y: y + BODY_BOX.y * cell,
          width: BODY_BOX.width * cell,
          height: BODY_BOX.height * cell,
        },
        room,
      )}
    >
      <MemberSprite
        look={member.look}
        pose={member.pose}
        phase={member.phase}
        hop={member.hop}
        hopKey={nowKey}
      />
    </div>
  );
}

/** The bubble or the raised hand's mark of the member that stands at (x, y), in front of everything that stands there. */
export function MemberMarks({ member, x, y, scale = 1, room }: Stand) {
  const bubbleY = -BODY_HEIGHT - 3 - BUBBLE_HEIGHT;
  const placed = (box: Box) =>
    overBox(
      {
        x: x + box.x * scale,
        y: y + box.y * scale,
        width: box.width * scale,
        height: box.height * scale,
      },
      room,
    );
  return (
    <>
      {member.bubble === null ? null : (
        <div css={placed({ ...BUBBLE_BOX, x: BUBBLE_GAP, y: bubbleY })}>
          <RoomBubble kind={member.bubble} phase={member.phase} />
        </div>
      )}
      {member.hand ? (
        <div
          css={placed({
            ...HAND_MARK_BOX,
            x: 25 + HAND_MARK_BOX.x,
            y: bubbleY - 7 + HAND_MARK_BOX.y,
          })}
        >
          <HandMark />
        </div>
      ) : null}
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
