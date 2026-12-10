import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import type { ReactNode } from "react";
import {
  DOING_DY,
  HEAD_Y,
  AgentCaption,
  AgentFigure,
  AgentMarks,
} from "./agent-figure.tsx";
import type { DrawnAgent } from "./drawn-agents.ts";
import type { Point } from "./message-flight.tsx";
import type { Box } from "./over-box.ts";
import { RoomDrawing } from "./room-drawing.tsx";
import { roomPaint } from "./room-paint.stylex.ts";
import { RoomWall } from "./room-wall.tsx";

const TABLE_LEFT = 88;
const TABLE_RIGHT = 344;
const TABLE_DEPTH = 74;
/** The far side's feet are under the table, so that only their heads and shoulders show over it. */
const FAR_FEET = 2;
/** The near side stands in front of the table. */
const NEAR_FEET = 106;
/** The PM stands at the left end of the table, its feet halfway down. */
const HEAD_X = 42;
const HEAD_FEET = 44;
/** From the feet of an agent standing on the carpet to the baseline of its name. */
const NAME_GAP = 16;
const PLATE_TOP = 4;
const PLATE_HEIGHT = 40;
const GAP = 8;

interface Place {
  agent: DrawnAgent;
  x: number;
  y: number;
}

export interface MeetingLayout {
  head: Place | null;
  far: Place[];
  near: Place[];
  tableTop: number;
  /** The width of each name plate on the far side. */
  plate: number;
  height: number;
}

function spread(agents: readonly DrawnAgent[], y: number): Place[] {
  const step = (TABLE_RIGHT - TABLE_LEFT) / Math.max(1, agents.length);
  return agents.map((agent, index) => ({
    agent,
    x: TABLE_LEFT + (index + 0.5) * step,
    y,
  }));
}

/**
 * The portfolio manager at the head of a long table. The other agents
 * alternate between the far side, behind name plates, and the near side, and
 * each side is spread evenly along the table. `top` moves everything down
 * when the room is taller than the scene needs.
 */
export function meetingLayout(
  agents: readonly DrawnAgent[],
  top = 0,
): MeetingLayout {
  const tableTop = 116 + top;
  const rest = agents.slice(1);
  const far = spread(
    rest.filter((_, index) => index % 2 === 0),
    tableTop + FAR_FEET,
  );
  return {
    head:
      agents.length === 0
        ? null
        : { agent: agents[0], x: HEAD_X, y: tableTop + HEAD_FEET },
    far,
    near: spread(
      rest.filter((_, index) => index % 2 === 1),
      tableTop + NEAR_FEET,
    ),
    tableTop,
    plate: Math.min(
      80,
      (TABLE_RIGHT - TABLE_LEFT) / Math.max(1, far.length) - 6,
    ),
    height: 116 + NEAR_FEET + NAME_GAP + DOING_DY + 4 + GAP,
  };
}

/** How far above its feet an agent at the table can be tapped. */
const HIT_ABOVE = 46;

/** Where each agent can be tapped: around its figure and its name, as wide as its share of its side of the table. */
export function meetingHits(
  layout: MeetingLayout,
): { agent: DrawnAgent; box: Box }[] {
  const { head, far, near, tableTop } = layout;
  const width = (side: readonly Place[]) =>
    (TABLE_RIGHT - TABLE_LEFT) / Math.max(1, side.length);
  const standing = (place: Place, wide: number) => ({
    agent: place.agent,
    box: {
      x: place.x - wide / 2,
      y: place.y - HIT_ABOVE,
      width: wide,
      height: HIT_ABOVE + NAME_GAP + DOING_DY + 4,
    },
  });
  return [
    ...(head === null ? [] : [standing(head, 2 * HEAD_X - 4)]),
    ...far.map((place) => ({
      agent: place.agent,
      box: {
        x: place.x - width(far) / 2,
        y: place.y - HIT_ABOVE,
        width: width(far),
        height: tableTop + PLATE_TOP + PLATE_HEIGHT - (place.y - HIT_ABOVE),
      },
    })),
    ...near.map((place) => standing(place, width(near))),
  ];
}

const styles = stylex.create({
  crisp: { shapeRendering: "crispEdges" },
  plate: {
    fill: color.card,
    stroke: color.border,
    strokeWidth: 1,
  },
});

function Table({ top }: { top: number }) {
  const width = TABLE_RIGHT - TABLE_LEFT;
  return (
    <g aria-hidden css={styles.crisp}>
      <rect
        x={TABLE_LEFT - 4}
        y={top - 2}
        width={width + 8}
        height={TABLE_DEPTH + 4}
        css={roomPaint.tableRim}
      />
      <rect
        x={TABLE_LEFT - 2}
        y={top}
        width={width + 4}
        height={TABLE_DEPTH}
        css={roomPaint.deskTop}
      />
      <rect
        x={TABLE_LEFT - 2}
        y={top + TABLE_DEPTH}
        width={width + 4}
        height={10}
        css={roomPaint.deskFront}
      />
      <rect
        x={TABLE_LEFT - 2}
        y={top + TABLE_DEPTH}
        width={width + 4}
        height={2}
        css={roomPaint.deskEdge}
      />
      <rect
        x={TABLE_LEFT + 4}
        y={top + TABLE_DEPTH + 10}
        width={6}
        height={14}
        css={roomPaint.deskEdge}
      />
      <rect
        x={TABLE_RIGHT - 10}
        y={top + TABLE_DEPTH + 10}
        width={6}
        height={14}
        css={roomPaint.deskEdge}
      />
      <rect
        x={TABLE_LEFT + 30}
        y={top + 46}
        width={14}
        height={10}
        fill="#FBF7EE"
      />
      <rect
        x={TABLE_LEFT + 32}
        y={top + 48}
        width={9}
        height={1}
        fill="#B9C3D0"
      />
      <rect
        x={TABLE_LEFT + 32}
        y={top + 51}
        width={7}
        height={1}
        fill="#B9C3D0"
      />
      <rect
        x={TABLE_RIGHT - 70}
        y={top + 50}
        width={12}
        height={9}
        fill="#FBF7EE"
      />
      <rect
        x={TABLE_LEFT + 120}
        y={top + 52}
        width={7}
        height={5}
        css={roomPaint.mug}
      />
    </g>
  );
}

/**
 * The meeting room, while the portfolio manager holds a meeting: the team
 * around a long table with the PM at its head. It shows a speech bubble over
 * the agent who speaks, the agents with a raised hand, and the bubble of each
 * agent that is still busy.
 */
export function MeetingScene({
  layout,
  room,
  board,
  nowKey,
  flights,
}: {
  layout: MeetingLayout;
  room: Box;
  board: string;
  nowKey: string;
  flights: (anchors: ReadonlyMap<string, Point>) => ReactNode;
}) {
  const { head, far, near, tableTop, plate } = layout;
  const front = [...(head === null ? [] : [head]), ...near];
  const anchors = new Map(
    [...front, ...far].map(({ agent, x, y }): [string, Point] => [
      agent.id,
      { x, y: y + HEAD_Y },
    ]),
  );
  const figure = (place: Place) => (
    <AgentFigure key={place.agent.id} {...place} room={room} nowKey={nowKey} />
  );
  return (
    <>
      <RoomDrawing room={room}>
        <RoomWall kind="meeting" height={room.height} board={board} />
      </RoomDrawing>
      {far.map(figure)}
      <RoomDrawing room={room}>
        <Table top={tableTop} />
        {far.map(({ agent, x }) => (
          <g key={agent.id}>
            <rect
              x={x - plate / 2}
              y={tableTop + PLATE_TOP}
              width={plate}
              height={PLATE_HEIGHT}
              css={[styles.crisp, styles.plate]}
            />
            <AgentCaption
              agent={agent}
              x={x}
              y={tableTop + PLATE_TOP + 13}
              maxWidth={plate - 6}
            />
          </g>
        ))}
        {front.map(({ agent, x, y }) => (
          <AgentCaption
            key={agent.id}
            agent={agent}
            x={x}
            y={y + NAME_GAP}
            maxWidth={
              agent === head?.agent
                ? 2 * HEAD_X - 10
                : (TABLE_RIGHT - TABLE_LEFT) / Math.max(1, near.length) - 6
            }
          />
        ))}
      </RoomDrawing>
      {front.map(figure)}
      {[...far, ...front].map((place) => (
        <AgentMarks key={place.agent.id} {...place} room={room} />
      ))}
      {flights(anchors)}
    </>
  );
}
