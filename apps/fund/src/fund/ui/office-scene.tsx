import * as stylex from "@stylexjs/stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import type { ReactNode } from "react";
import {
  DOING_DY,
  HEAD_Y,
  MemberCaption,
  MemberFigure,
  MemberMarks,
} from "./member-figure.tsx";
import type { Point } from "./message-flight.tsx";
import { overBox, type Box } from "./over-box.ts";
import { PixelArt } from "./pixel-art.tsx";
import type { PixelRect } from "./pixel-rects.ts";
import { RoomDrawing } from "./room-drawing.tsx";
import type { RoomMember } from "./room-members.ts";
import { roomPaint } from "./room-paint.stylex.ts";
import { ROOM_WIDTH, RoomWall } from "./room-wall.tsx";

/** How far left of its desk's middle a member sits. */
const SIT_X = -6;
/** How far a figure reaches above its feet, to the top of a raised hand's "!". */
const ABOVE = 69;
/** How far the desk's legs reach below its feet. */
const LEGS = 18;
/** From the legs to the baseline of the name. */
const NAME_GAP = 12;
const GAP = 8;

const DESK_TOP = -8;
const LAPTOP_X = 9;
/** The light on the back of an open laptop, from the middle of its desk. */
const LIGHT: PixelRect = {
  x: LAPTOP_X + 9,
  y: DESK_TOP - 8,
  width: 4,
  height: 4,
  fill: "#5FD38A",
};

interface Desk {
  member: RoomMember;
  x: number;
  y: number;
}

export interface OfficeLayout {
  desks: Desk[];
  scale: number;
  column: number;
  height: number;
}

/** Splits `count` into `rows` rows, the earlier rows taking one more when it does not divide. */
function rowSizes(count: number, rows: number): number[] {
  return Array.from(
    { length: rows },
    (_, row) => Math.floor(count / rows) + (row < count % rows ? 1 : 0),
  );
}

/**
 * One desk for each member, in rows of three for up to six members and rows
 * of four for seven or eight, each row centred, the desks of four to a row a
 * fifth smaller. `top` moves the rows down when the room is taller than they
 * need.
 */
export function officeLayout(
  members: readonly RoomMember[],
  top = 0,
): OfficeLayout {
  const columns = members.length >= 7 ? 4 : 3;
  const scale = columns === 4 ? 0.8 : 1;
  const column = ROOM_WIDTH / columns;
  const below = LEGS * scale + NAME_GAP + DOING_DY + 4;
  const pitch = Math.ceil(ABOVE * scale + below + GAP);
  const firstY = (columns === 4 ? 132 : 140) + top;
  const sizes = rowSizes(members.length, Math.ceil(members.length / columns));
  const desks: Desk[] = [];
  sizes.forEach((size, row) => {
    const start = sizes.slice(0, row).reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < size; index += 1) {
      desks.push({
        member: members[start + index],
        x: ROOM_WIDTH / 2 + (index - (size - 1) / 2) * column,
        y: firstY + row * pitch,
      });
    }
  });
  const lastY = firstY + (sizes.length - 1) * pitch;
  return {
    desks,
    scale,
    column,
    height: Math.ceil(lastY + below + GAP - top),
  };
}

/** Where each member can be tapped: its desk's column, from the top of its figure to under what it does. */
export function officeHits(
  layout: OfficeLayout,
): { member: RoomMember; box: Box }[] {
  const { desks, scale, column } = layout;
  const below = LEGS * scale + NAME_GAP + DOING_DY + 4;
  return desks.map(({ member, x, y }) => ({
    member,
    box: {
      x: x - column / 2,
      y: y - ABOVE * scale,
      width: column,
      height: ABOVE * scale + below,
    },
  }));
}

const glow = stylex.keyframes({
  "0%": { opacity: 0.55 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  crisp: { shapeRendering: "crispEdges" },
  glow: {
    animationName: {
      default: glow,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.3s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
});

function DeskFront({ laptop }: { laptop: RoomMember["laptop"] }) {
  const top = DESK_TOP;
  const lx = LAPTOP_X;
  return (
    <g aria-hidden css={styles.crisp}>
      <rect x={-34} y={top} width={68} height={5} css={roomPaint.deskTop} />
      <rect
        x={-34}
        y={top + 5}
        width={68}
        height={2}
        css={roomPaint.deskEdge}
      />
      <rect
        x={-31}
        y={top + 7}
        width={62}
        height={13}
        css={roomPaint.deskFront}
      />
      <rect
        x={-31}
        y={top + 7}
        width={62}
        height={1}
        css={roomPaint.deskEdge}
      />
      <rect
        x={-30}
        y={top + 20}
        width={4}
        height={6}
        css={roomPaint.deskEdge}
      />
      <rect x={26} y={top + 20} width={4} height={6} css={roomPaint.deskEdge} />
      <rect
        x={-6}
        y={top + 11}
        width={12}
        height={2}
        css={roomPaint.deskEdge}
      />
      {laptop === "closed" ? (
        <>
          <rect
            x={lx - 1}
            y={top - 3}
            width={24}
            height={3}
            css={roomPaint.lidEdge}
          />
          <rect x={lx} y={top - 3} width={22} height={2} css={roomPaint.lid} />
        </>
      ) : (
        <>
          <rect
            x={lx}
            y={top - 13}
            width={22}
            height={13}
            css={roomPaint.lidEdge}
          />
          <rect
            x={lx + 1}
            y={top - 12}
            width={20}
            height={11}
            css={roomPaint.lid}
          />
          <rect
            x={lx - 2}
            y={top - 1}
            width={26}
            height={2}
            css={roomPaint.lidEdge}
          />
          {laptop === "lit" ? null : (
            <rect
              x={lx + 9}
              y={top - 8}
              width={4}
              height={4}
              css={roomPaint.screenOff}
            />
          )}
        </>
      )}
      <rect x={-30} y={top - 4} width={7} height={4} css={roomPaint.mug} />
      <rect x={-29} y={top - 3} width={5} height={2} fill="#8A5A3A" />
    </g>
  );
}

/**
 * The office while the team works apart: a desk for each member with a
 * laptop that is lit while it is in a turn, its bubble over it, and its name
 * and what it does under the desk.
 */
export function OfficeScene({
  layout,
  room,
  board,
  nowKey,
  flights,
}: {
  layout: OfficeLayout;
  room: Box;
  board: string;
  nowKey: string;
  flights: (anchors: ReadonlyMap<string, Point>) => ReactNode;
}) {
  const { desks, scale, column } = layout;
  const anchors = new Map(
    desks.map((desk): [string, Point] => [
      desk.member.id,
      { x: desk.x + SIT_X * scale, y: desk.y + HEAD_Y * scale },
    ]),
  );
  const stand = ({ member, x, y }: Desk) => ({
    member,
    x: x + SIT_X * scale,
    y,
    scale,
    room,
  });
  return (
    <>
      <RoomDrawing room={room}>
        <RoomWall kind="office" height={room.height} board={board} />
      </RoomDrawing>
      {desks.map((desk) => (
        <MemberFigure key={desk.member.id} {...stand(desk)} nowKey={nowKey} />
      ))}
      <RoomDrawing room={room}>
        {desks.map(({ member, x, y }) => (
          <g key={member.id}>
            <g
              transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`}
            >
              <DeskFront laptop={member.laptop} />
            </g>
            <MemberCaption
              member={member}
              x={x}
              y={y + LEGS * scale + NAME_GAP}
              maxWidth={column - 8}
            />
          </g>
        ))}
      </RoomDrawing>
      {desks.map(({ member, x, y }) =>
        member.laptop === "lit" ? (
          <div
            key={member.id}
            css={overBox(
              {
                x: x + LIGHT.x * scale,
                y: y + LIGHT.y * scale,
                width: LIGHT.width * scale,
                height: LIGHT.height * scale,
              },
              room,
            )}
          >
            <PixelArt rects={[LIGHT]} box={LIGHT} isCrisp css={styles.glow} />
          </div>
        ) : null,
      )}
      {desks.map((desk) => (
        <MemberMarks key={desk.member.id} {...stand(desk)} />
      ))}
      {flights(anchors)}
    </>
  );
}
