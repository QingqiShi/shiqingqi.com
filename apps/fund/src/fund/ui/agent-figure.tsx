import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { animate } from "@tuja/ui/primitives/motion.stylex";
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
import { roomPaint } from "./room-paint.stylex.ts";

/** The size of a sprite cell in the room's units. */
const CELL = 3;
const BODY_HEIGHT = 12 * CELL;
/** How far to the right of an agent's centre its bubble starts. */
const BUBBLE_GAP = 16;
/** How far above an agent's feet a message arrives. */
export const HEAD_Y = -44;
/** How far below an agent's feet its name sits, and how far below the name the line about what it does sits, under its context gauge. */
export const NAME_DY = 30;
export const DOING_DY = 22;
const GAUGE_DY = 4;
const GAUGE_WIDTH = 36;
const GAUGE_HEIGHT = 5;
/** From this share of the way to compaction on, the gauge shows as one to watch. */
const NEAR_COMPACTION = 0.8;

const styles = stylex.create({
  name: {
    fill: color.mutedForeground,
  },
  doing: {
    fill: color.successText,
    fontWeight: font.weight_6,
  },
  crisp: { shapeRendering: "crispEdges" },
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

/** The bubble and the raised-hand mark of the agent that stands at (x, y), drawn in front of everything else that stands there. */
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

/**
 * How close the agent's context is to the point where its agent session
 * compacts it: the bar is full at that point, and turns amber near it.
 * Nothing shows before the agent's first response.
 */
function ContextGauge({
  agent,
  x,
  y,
}: {
  agent: DrawnAgent;
  x: number;
  y: number;
}) {
  const { context } = agent;
  if (context === null) return null;
  const left = Math.round(x - GAUGE_WIDTH / 2);
  const inner = GAUGE_WIDTH - 2;
  const filled = Math.max(
    1,
    Math.min(inner, Math.round((context.tokens / context.compactAt) * inner)),
  );
  return (
    <g css={styles.crisp}>
      <rect
        x={left}
        y={y}
        width={GAUGE_WIDTH}
        height={GAUGE_HEIGHT}
        css={roomPaint.gaugeFrame}
      />
      <rect
        x={left + 1}
        y={y + 1}
        width={inner}
        height={GAUGE_HEIGHT - 2}
        css={roomPaint.gaugeTrack}
      />
      <rect
        x={left + 1}
        y={y + 1}
        width={filled}
        height={GAUGE_HEIGHT - 2}
        css={
          context.tokens >= context.compactAt * NEAR_COMPACTION
            ? roomPaint.gaugeNear
            : roomPaint.gaugeFill
        }
      />
    </g>
  );
}

/** An agent's short name, under it the gauge of its context, and under that in green what it does while in a turn. */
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
        key={agent.label}
        x={x}
        y={y}
        maxWidth={maxWidth}
        css={[typeRole.caption, styles.name, animate.fadeIn]}
      >
        {agent.label}
      </FitText>
      <ContextGauge agent={agent} x={x} y={y + GAUGE_DY} />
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
