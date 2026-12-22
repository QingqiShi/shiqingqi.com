import * as stylex from "@stylexjs/stylex";
import type { StyleProp } from "@tuja/ui/types";
import { useId } from "react";
import { roomPaint } from "./room-paint.stylex.ts";

/** The width of every room, in its own units. */
export const ROOM_WIDTH = 360;
/** Where the wall meets the floor. */
export const FLOOR_Y = 92;

const styles = stylex.create({
  backdrop: {
    position: "absolute",
    inset: 0,
    inlineSize: "100%",
    blockSize: "100%",
    overflow: "visible",
    pointerEvents: "none",
    shapeRendering: "crispEdges",
  },
});

/** How far the backdrop extends past the drawing, in room units: far enough to cover any screen at the room's smallest scale. */
const REACH = 4000;

/**
 * The wall and the floor of `RoomWall` without the things that stand on
 * them. They repeat in the same pattern past the room's drawing on every side,
 * so that a stage larger than the drawing shows one room. It fills the
 * positioned box that holds the drawing, and overflows it.
 */
export function RoomBackdrop({
  kind,
  height,
  css,
}: {
  kind: "office" | "meeting";
  /** The height of the room, in its own units. */
  height: number;
  css?: StyleProp;
}) {
  const office = kind === "office";
  const id = useId();
  const stripeId = `${id}-stripe`;
  const floorId = `${id}-floor`;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${String(ROOM_WIDTH)} ${String(height)}`}
      css={[styles.backdrop, css]}
    >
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
    </svg>
  );
}
