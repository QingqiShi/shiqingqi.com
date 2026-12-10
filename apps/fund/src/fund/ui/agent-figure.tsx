import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import { BODY_BOX, AgentSprite } from "./agent-sprite.tsx";
import type { DrawnAgent } from "./drawn-agents.ts";
import { FitText } from "./fit-text.tsx";
import { overBox, type Box } from "./over-box.ts";
import {
  BUBBLE_BOX,
  BUBBLE_HEIGHT,
  HAND_MARK_BOX,
  HandMark,
  RoomBubble,
} from "./room-bubble.tsx";

/** The size of a sprite cell in the room's units. */
const CELL = 3;
const BODY_HEIGHT = 12 * CELL;
/** How far an agent's bubble starts right of its middle. */
const BUBBLE_GAP = 16;
/** How far above its feet a message reaches an agent. */
export const HEAD_Y = -44;
/** Where an agent's name stands under its feet, and the line of what it does under that. */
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

/** Where an agent stands in the room: its feet, and the size of its sprite. */
interface Stand {
  agent: DrawnAgent;
  x: number;
  y: number;
  scale?: number;
  /** The room that it stands in. */
  room: Box;
}

/** An agent's sprite with its feet at (x, y). */
export function AgentFigure({
  agent,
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
      <AgentSprite
        look={agent.look}
        pose={agent.pose}
        phase={agent.phase}
        hop={agent.hop}
        hopKey={nowKey}
      />
    </div>
  );
}

/** The bubble or the raised hand's mark of the agent that stands at (x, y), in front of everything that stands there. */
export function AgentMarks({ agent, x, y, scale = 1, room }: Stand) {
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
      {agent.bubble === null ? null : (
        <div css={placed({ ...BUBBLE_BOX, x: BUBBLE_GAP, y: bubbleY })}>
          <RoomBubble kind={agent.bubble} phase={agent.phase} />
        </div>
      )}
      {agent.hand ? (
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

/** An agent's short name, and under it in green what it does while in a turn. */
export function AgentCaption({
  agent,
  x,
  y,
  maxWidth,
}: {
  agent: DrawnAgent;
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
        {agent.label}
      </FitText>
      {agent.doing === null ? null : (
        <FitText
          x={x}
          y={y + DOING_DY}
          maxWidth={maxWidth}
          css={[typeRole.caption, styles.doing]}
        >
          {agent.doing}
        </FitText>
      )}
    </>
  );
}
