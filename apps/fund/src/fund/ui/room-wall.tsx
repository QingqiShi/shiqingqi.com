import * as stylex from "@stylexjs/stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import { useId } from "react";
import { FitText } from "./fit-text.tsx";
import { BUBBLE_INK } from "./room-bubble.tsx";
import { roomPaint } from "./room-paint.stylex.ts";

export const ROOM_WIDTH = 360;
/** Where the wall meets the floor. */
export const FLOOR_Y = 92;

const STARS: readonly (readonly [number, number])[] = [
  [8, 8],
  [22, 18],
  [14, 30],
  [34, 10],
  [40, 28],
];

const styles = stylex.create({
  crisp: { shapeRendering: "crispEdges" },
  boardText: {
    fill: "#3B2A1A",
    fontWeight: font.weight_7,
  },
});

function Window({ x, y }: { x: number; y: number }) {
  const skyId = useId();
  const w = 64;
  const h = 46;
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" css={roomPaint.skyTop} />
          <stop offset="1" css={roomPaint.skyBottom} />
        </linearGradient>
      </defs>
      <rect
        x={-3}
        y={-3}
        width={w + 6}
        height={h + 6}
        css={roomPaint.windowFrame}
      />
      <rect width={w} height={h} fill={`url(#${skyId})`} />
      <rect x={8} y={14} width={22} height={4} css={roomPaint.cloud} />
      <rect x={12} y={10} width={8} height={4} css={roomPaint.cloud} />
      <rect x={18} y={8} width={6} height={6} css={roomPaint.cloud} />
      <rect x={w - 18} y={6} width={10} height={10} css={roomPaint.sun} />
      <rect x={w - 20} y={8} width={14} height={6} css={roomPaint.sun} />
      <rect x={w - 16} y={4} width={6} height={14} css={roomPaint.sun} />
      <rect x={w - 18} y={6} width={10} height={10} css={roomPaint.moon} />
      <rect x={w - 15} y={5} width={9} height={9} css={roomPaint.moonShadow} />
      {STARS.map(([sx, sy]) => (
        <rect
          key={`${String(sx)}-${String(sy)}`}
          x={sx}
          y={sy}
          width={2}
          height={2}
          css={roomPaint.star}
        />
      ))}
      <rect x={w / 2 - 1.5} width={3} height={h} css={roomPaint.windowFrame} />
      <rect y={h / 2 - 1.5} width={w} height={3} css={roomPaint.windowFrame} />
      <rect x={-5} y={h + 3} width={w + 10} height={4} css={roomPaint.trim} />
    </g>
  );
}

function Clock({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <rect width={24} height={24} css={roomPaint.clockRim} />
      <rect x={2} y={2} width={20} height={20} css={roomPaint.clockFace} />
      <rect x={11} y={5} width={2} height={8} fill={BUBBLE_INK} />
      <rect x={11} y={11} width={7} height={2} fill={BUBBLE_INK} />
    </g>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <rect x={2} y={24} width={12} height={14} css={roomPaint.pot} />
      <rect y={22} width={16} height={4} css={roomPaint.pot} />
      <rect x={3} y={6} width={4} height={16} css={roomPaint.plant} />
      <rect x={8} width={4} height={22} css={roomPaint.plant} />
      <rect x={-2} y={10} width={6} height={4} css={roomPaint.plant} />
      <rect x={12} y={8} width={6} height={4} css={roomPaint.plant} />
    </g>
  );
}

/**
 * The back wall and the floor of a room: a window that shows the sky of the
 * page's theme, a whiteboard that says what the team is doing, a clock and a
 * plant. The office has a plank floor. The meeting room has different walls,
 * a carpet, and its window on the other side.
 */
export function RoomWall({
  kind,
  height,
  board,
}: {
  kind: "office" | "meeting";
  height: number;
  /** What the whiteboard says. */
  board: string;
}) {
  const office = kind === "office";
  const stripes = Array.from(
    { length: Math.ceil(ROOM_WIDTH / 24) },
    (_, index) => index * 24,
  );
  const rows = Array.from(
    { length: Math.ceil((height - FLOOR_Y - 12) / 14) },
    (_, index) => index,
  );
  return (
    <g aria-hidden>
      <g css={styles.crisp}>
        <rect
          width={ROOM_WIDTH}
          height={FLOOR_Y}
          css={office ? roomPaint.wall : roomPaint.meetingWall}
        />
        {stripes.map((x) => (
          <rect
            key={x}
            x={x}
            width={12}
            height={FLOOR_Y}
            css={office ? roomPaint.wallStripe : roomPaint.meetingStripe}
          />
        ))}
        <rect
          y={FLOOR_Y - 6}
          width={ROOM_WIDTH}
          height={6}
          css={office ? roomPaint.trim : roomPaint.meetingTrim}
        />
        <rect
          y={FLOOR_Y}
          width={ROOM_WIDTH}
          height={height - FLOOR_Y}
          css={office ? roomPaint.floor : roomPaint.carpet}
        />
        {rows.map((row) => {
          const y = FLOOR_Y + 12 + row * 14;
          return office ? (
            <g key={row}>
              <rect y={y} width={ROOM_WIDTH} height={2} css={roomPaint.plank} />
              {Array.from({ length: 6 }, (_, index) => (
                <rect
                  key={index}
                  x={(row % 2) * 30 + index * 60}
                  y={y - 12}
                  width={2}
                  height={12}
                  css={roomPaint.plank}
                />
              ))}
            </g>
          ) : (
            <g key={row}>
              {Array.from({ length: 12 }, (_, index) => (
                <rect
                  key={index}
                  x={(row % 2) * 15 + index * 30 + 6}
                  y={y - 6}
                  width={4}
                  height={4}
                  css={roomPaint.carpetDot}
                />
              ))}
            </g>
          );
        })}
        <Window x={office ? 20 : 276} y={14} />
        <rect
          x={128}
          y={12}
          width={104}
          height={44}
          css={roomPaint.boardFrame}
        />
        <rect x={131} y={15} width={98} height={38} css={roomPaint.board} />
        <rect x={136} y={56} width={88} height={3} css={roomPaint.boardFrame} />
        <rect x={150} y={54} width={10} height={3} fill="#E25A5A" />
        <rect x={164} y={54} width={10} height={3} fill="#3A6DB5" />
        <Clock x={office ? 300 : 26} y={20} />
        <Plant x={office ? 324 : 70} y={40} />
      </g>
      <FitText
        x={ROOM_WIDTH / 2}
        y={39}
        maxWidth={90}
        css={[typeRole.body, styles.boardText]}
      >
        {board}
      </FitText>
    </g>
  );
}

/** How far the backdrop extends past the drawing, in room units: far enough to cover any screen at the room's smallest scale. */
const REACH = 4000;

/**
 * The wall and the floor of `RoomWall` without the things that stand on
 * them. They repeat in the same pattern past the room's drawing on every side,
 * so that a stage larger than the drawing shows one room. It is drawn in room
 * units, in an SVG over the same box, and overflows that box.
 */
export function RoomBackdrop({
  kind,
  height,
}: {
  kind: "office" | "meeting";
  height: number;
}) {
  const office = kind === "office";
  const id = useId();
  const stripeId = `${id}-stripe`;
  const floorId = `${id}-floor`;
  return (
    <g aria-hidden css={styles.crisp}>
      <defs>
        <pattern
          id={stripeId}
          patternUnits="userSpaceOnUse"
          width={24}
          height={FLOOR_Y}
        >
          <rect
            width={24}
            height={FLOOR_Y}
            css={office ? roomPaint.wall : roomPaint.meetingWall}
          />
          <rect
            width={12}
            height={FLOOR_Y}
            css={office ? roomPaint.wallStripe : roomPaint.meetingStripe}
          />
        </pattern>
        <pattern
          id={floorId}
          patternUnits="userSpaceOnUse"
          y={FLOOR_Y}
          width={office ? 60 : 30}
          height={28}
        >
          {office ? (
            <>
              <rect width={60} height={28} css={roomPaint.floor} />
              <rect width={2} height={12} css={roomPaint.plank} />
              <rect y={12} width={60} height={2} css={roomPaint.plank} />
              <rect x={30} y={14} width={2} height={12} css={roomPaint.plank} />
              <rect y={26} width={60} height={2} css={roomPaint.plank} />
            </>
          ) : (
            <>
              <rect width={30} height={28} css={roomPaint.carpet} />
              <rect
                x={6}
                y={6}
                width={4}
                height={4}
                css={roomPaint.carpetDot}
              />
              <rect
                x={21}
                y={20}
                width={4}
                height={4}
                css={roomPaint.carpetDot}
              />
            </>
          )}
        </pattern>
      </defs>
      <rect
        x={-REACH}
        y={-REACH}
        width={ROOM_WIDTH + 2 * REACH}
        height={REACH + FLOOR_Y}
        fill={`url(#${stripeId})`}
      />
      <rect
        x={-REACH}
        y={FLOOR_Y - 6}
        width={ROOM_WIDTH + 2 * REACH}
        height={6}
        css={office ? roomPaint.trim : roomPaint.meetingTrim}
      />
      <rect
        x={-REACH}
        y={FLOOR_Y}
        width={ROOM_WIDTH + 2 * REACH}
        height={height - FLOOR_Y + REACH}
        fill={`url(#${floorId})`}
      />
    </g>
  );
}
