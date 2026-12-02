"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import {
  duration,
  easing,
  motionConstants,
} from "@tuja/ui/primitives/motion.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import { useEffect, useState } from "react";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import type { RoomState } from "./room-of.ts";
import { seatPoints, type Point } from "./seat-points.ts";
import { shortName } from "./short-name.ts";
import { useSeatLabel } from "./use-seat-label.ts";

const WIDTH = 360;
const HEIGHT = 216;
const SEAT_RADIUS = 18;
const FLIGHT_FADE_MS = 1_100;

const styles = stylex.create({
  svg: {
    display: "block",
    inlineSize: "100%",
    blockSize: "auto",
    maxInlineSize: "30rem",
    marginInline: "auto",
    overflow: "visible",
  },
  table: {
    fill: color.muted,
    stroke: color.border,
    strokeWidth: 1,
    transition: `fill ${duration._200} ${easing.ease}, stroke ${duration._200} ${easing.ease}`,
  },
  tableMeeting: {
    fill: color.infoSubtle,
    stroke: color.info,
  },
  tableText: {
    fill: color.mutedForeground,
  },
  tableTextMeeting: {
    fill: color.infoText,
    fontWeight: font.weight_6,
  },
  seat: {
    fill: color.card,
    stroke: color.borderStrong,
    strokeWidth: 1,
    transition: `fill ${duration._200} ${easing.ease}, stroke ${duration._200} ${easing.ease}`,
  },
  speaking: {
    fill: color.primary,
    stroke: color.primary,
  },
  acting: {
    stroke: color.foreground,
    strokeWidth: 2.5,
  },
  addressee: {
    stroke: color.info,
    strokeWidth: 2.5,
  },
  short: {
    fill: color.foreground,
    fontWeight: font.weight_6,
  },
  shortSpeaking: {
    fill: color.primaryForeground,
  },
  name: {
    fill: color.mutedForeground,
  },
  flight: {
    transition: {
      default: `transform ${duration._800} ${easing.spring}, opacity ${duration._200} ${easing.ease}`,
      [motionConstants.REDUCED_MOTION]: "none",
    },
  },
  at: (x: number, y: number) => ({
    transform: `translate(${String(x)}px, ${String(y)}px)`,
  }),
  gone: {
    opacity: 0,
  },
  envelope: {
    fill: color.card,
    stroke: color.foreground,
    strokeWidth: 1.5,
    strokeLinejoin: "round",
  },
  flap: {
    fill: "none",
    stroke: color.foreground,
    strokeWidth: 1.5,
    strokeLinejoin: "round",
  },
});

/** The letters inside a seat: the capitals of the first two words of an analyst's short name, or its first two letters. */
function initials(name: string): string {
  const short = shortName(name);
  const words = short.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
  const letters =
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : short.slice(0, 2);
  return letters.toUpperCase();
}

function Flight({ from, to }: { from: Point; to: Point }) {
  const [phase, setPhase] = useState<"start" | "moving" | "gone">("start");
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        setPhase("moving");
      });
    });
    const fade = setTimeout(() => {
      setPhase("gone");
    }, FLIGHT_FADE_MS);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      clearTimeout(fade);
    };
  }, []);
  const at = phase === "start" ? from : to;
  return (
    <g
      aria-hidden
      css={[
        styles.flight,
        styles.at(at.x, at.y),
        phase === "gone" && styles.gone,
      ]}
    >
      <rect
        x={-9}
        y={-6.5}
        width={18}
        height={13}
        rx={2}
        css={styles.envelope}
      />
      <path d="M-9 -6.5 L0 1 L9 -6.5" css={styles.flap} />
    </g>
  );
}

/**
 * The team around a table while a session runs: who speaks, who sent a
 * message to whom, whose hand is up, and whether a meeting is on.
 */
export function SessionRoom({
  seats,
  room,
  now,
}: {
  /** The team now, the portfolio manager first. */
  seats: readonly RoomSeat[];
  room: RoomState;
  /** The entry being shown as happening now. */
  now: RecordLine | null;
}) {
  const reducedMotion = useReducedMotion();
  const pmShort = t({ en: "PM", zh: "经理" });
  const riskShort = t({ en: "Risk", zh: "风控" });
  const seatLabel = useSeatLabel();
  const meetingText = t({ en: "Meeting", zh: "开会中" });
  const apartText = t({ en: "Working", zh: "各自工作" });
  const label = t({
    en: "The team around a table: {count} members.",
    zh: "团队围坐一桌，共 {count} 人。",
  }).replace("{count}", String(seats.length));

  const points = seatPoints(seats.length, WIDTH, HEIGHT);
  const pointOf = new Map(seats.map((seat, index) => [seat.id, points[index]]));
  const speaker = now?.kind === "said" ? now.seat : undefined;
  const sender = now?.kind === "message" ? now.seat : undefined;
  const acting = now?.seat;
  const addressees = new Set(now?.kind === "message" ? now.toSeats : []);
  const hands = new Set(room.hands);
  const from = sender === undefined ? undefined : pointOf.get(sender);

  return (
    <svg
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      role="img"
      aria-label={label}
      css={styles.svg}
    >
      <ellipse
        cx={WIDTH / 2}
        cy={HEIGHT / 2 - 9}
        rx={62}
        ry={22}
        css={[styles.table, room.meeting && styles.tableMeeting]}
      />
      <text
        x={WIDTH / 2}
        y={HEIGHT / 2 - 9}
        textAnchor="middle"
        dominantBaseline="central"
        css={[
          typeRole.caption,
          styles.tableText,
          room.meeting && styles.tableTextMeeting,
        ]}
      >
        {room.meeting ? meetingText : apartText}
      </text>
      {seats.map((seat, index) => {
        const { x, y } = points[index];
        const speaking = seat.id === speaker;
        const inward = x > WIDTH / 2 ? -1 : 1;
        return (
          <g key={seat.id} transform={`translate(${String(x)} ${String(y)})`}>
            <circle
              r={SEAT_RADIUS}
              css={[
                styles.seat,
                seat.id === acting && styles.acting,
                addressees.has(seat.id) && styles.addressee,
                speaking && styles.speaking,
              ]}
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              css={[
                typeRole.caption,
                styles.short,
                speaking && styles.shortSpeaking,
              ]}
            >
              {seat.role === "pm"
                ? pmShort
                : seat.role === "risk"
                  ? riskShort
                  : initials(seat.name)}
            </text>
            <text
              y={SEAT_RADIUS + 13}
              textAnchor="middle"
              css={[typeRole.caption, styles.name]}
            >
              {seatLabel(seat)}
            </text>
            {hands.has(seat.id) ? (
              <text
                x={inward * (SEAT_RADIUS + 3)}
                textAnchor={inward < 0 ? "end" : "start"}
                dominantBaseline="central"
                aria-hidden
                css={typeRole.body}
              >
                ✋
              </text>
            ) : null}
          </g>
        );
      })}
      {now === null || from === undefined || reducedMotion
        ? null
        : now.toSeats.map((id) => {
            const to = pointOf.get(id);
            return to === undefined ? null : (
              <Flight key={`${now.id}-${id}`} from={from} to={to} />
            );
          })}
    </svg>
  );
}
