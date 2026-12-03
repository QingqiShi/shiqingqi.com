"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { useEffect, useState } from "react";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import { meetingLayout, MeetingScene } from "./meeting-scene.tsx";
import type { MemberLook } from "./member-looks.ts";
import { MessageFlight, type Point } from "./message-flight.tsx";
import { officeLayout, OfficeScene } from "./office-scene.tsx";
import type { Box } from "./over-box.ts";
import { isLetter, roomMembers, type RoomMember } from "./room-members.ts";
import type { RoomState } from "./room-of.ts";
import { ROOM_WIDTH } from "./room-wall.tsx";
import { useSeatLabel } from "./use-seat-label.ts";
import { useToolLabel } from "./use-tool-label.ts";

const BESIDE = "@container (width >= 44rem)";
const FADE_MS = 320;
const noFlights = () => null;

const fadeIn = stylex.keyframes({
  "0%": { opacity: 0 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  room: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    inlineSize: "100%",
    maxInlineSize: {
      default: "min(30rem, 42dvh)",
      [BESIDE]: "30rem",
    },
    marginInline: "auto",
  },
  shape: (width: number, height: number) => ({
    aspectRatio: `${String(width)} / ${String(height)}`,
  }),
  layer: { position: "absolute", inset: 0 },
  fadeIn: {
    animationName: {
      default: fadeIn,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: `${String(FADE_MS)}ms`,
    animationTimingFunction: "ease-out",
    animationFillMode: "both",
  },
});

/** The members at each size up to `atMost`. A room of seven or eight has smaller desks than one of six. */
function sizesTo(
  members: readonly RoomMember[],
  atMost = members.length,
): RoomMember[][] {
  return Array.from({ length: atMost }, (_, size) =>
    Array.from({ length: size + 1 }, (_, i) => members[i % members.length]),
  );
}

/**
 * The team while a session runs, in pixel scenes drawn as Buddy is: the
 * office while they work apart, each at a desk with a laptop that is lit
 * while it is in a turn and a bubble that shows the tool it uses, and the
 * meeting room around a long table while the portfolio manager holds a
 * meeting. It shows who speaks, who sent a message to whom, and whose hand
 * is up; the scenes cross-fade when a meeting starts or ends.
 */
export function SessionRoom({
  seats,
  looks,
  room,
  now,
  working,
  activityKnown,
  atMost,
}: {
  /** The team now, the portfolio manager first. */
  seats: readonly RoomSeat[];
  /** How each seat looks, kept for good from the order of hire. */
  looks: ReadonlyMap<string, MemberLook>;
  room: RoomState;
  /** The entry being shown as happening now. */
  now: RecordLine | null;
  /** The seats in a turn, each with the tool it called last in the turn, null before its first call. */
  working: ReadonlyMap<string, string | null>;
  /** False when the page does not know who is at work: everyone is drawn neither at work nor idle. */
  activityKnown: boolean;
  /** The largest team the session reaches, whose height the room keeps from the start. */
  atMost?: number;
}) {
  const reducedMotion = useReducedMotion();
  const seatLabel = useSeatLabel();
  const toolLabel = useToolLabel();
  const meetingText = t({ en: "Meeting", zh: "开会中" });
  const apartText = t({ en: "Working", zh: "各自工作" });
  const teamText = t({
    en: "The team: {count} members.",
    zh: "团队共 {count} 人。",
  }).replace("{count}", String(seats.length));
  const workingText = t({ en: "At work: {who}.", zh: "正在工作：{who}。" });
  const doingText = t({ en: "{seat} ({doing})", zh: "{seat}（{doing}）" });
  const separator = t({ en: ", ", zh: "、" });

  const scene = room.meeting ? "meeting" : "office";
  const [shown, setShown] = useState<{
    scene: "meeting" | "office";
    leaving: "meeting" | "office" | null;
  }>({ scene, leaving: null });
  if (shown.scene !== scene) {
    setShown({ scene, leaving: reducedMotion ? null : shown.scene });
  }
  useEffect(() => {
    if (shown.leaving === null) return;
    const timer = setTimeout(() => {
      setShown((current) => ({ scene: current.scene, leaving: null }));
    }, FADE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);

  const members = roomMembers({
    team: seats,
    looks,
    room,
    now,
    working,
    activityKnown,
    seatLabel,
    toolLabel,
  });
  const officeHeight = officeLayout(members).height;
  const meetingHeight = meetingLayout(members).height;
  const height = Math.max(
    officeHeight,
    meetingHeight,
    ...sizesTo(members, atMost).map((team) => officeLayout(team).height),
  );
  const office = officeLayout(members, (height - officeHeight) / 2);
  const meeting = meetingLayout(members, (height - meetingHeight) / 2);
  const box: Box = { x: 0, y: 0, width: ROOM_WIDTH, height };
  const nowKey = now?.id ?? "";

  const atWork = seats.flatMap((seat) => {
    const tool = working.get(seat.id);
    return tool === undefined
      ? []
      : [
          doingText
            .replace("{seat}", seatLabel(seat))
            .replace("{doing}", toolLabel(tool)),
        ];
  });
  const label =
    atWork.length === 0
      ? teamText
      : `${teamText} ${workingText.replace("{who}", atWork.join(separator))}`;

  const flights = (anchors: ReadonlyMap<string, Point>) => {
    if (!isLetter(now) || reducedMotion) return null;
    const from = anchors.get(now.seat);
    return from === undefined
      ? null
      : now.toSeats.map((id) => {
          const to = anchors.get(id);
          return to === undefined ? null : (
            <MessageFlight
              key={`${now.id}-${id}`}
              from={from}
              to={to}
              room={box}
            />
          );
        });
  };
  const layers = shown.leaving === null ? [scene] : [shown.leaving, scene];

  return (
    <div
      role="img"
      aria-label={label}
      css={[styles.room, styles.shape(ROOM_WIDTH, height)]}
    >
      {layers.map((layer) => (
        <div
          key={layer}
          css={[
            styles.layer,
            layer === scene && shown.leaving !== null && styles.fadeIn,
          ]}
        >
          {layer === "meeting" ? (
            <MeetingScene
              layout={meeting}
              room={box}
              board={meetingText}
              nowKey={nowKey}
              flights={layer === scene ? flights : noFlights}
            />
          ) : (
            <OfficeScene
              layout={office}
              room={box}
              board={apartText}
              nowKey={nowKey}
              flights={layer === scene ? flights : noFlights}
            />
          )}
        </div>
      ))}
    </div>
  );
}
