"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useEffect, useState, type ReactNode } from "react";
import type { RoomState } from "../record/room-of.ts";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import { meetingHits, meetingLayout, MeetingScene } from "./meeting-scene.tsx";
import type { MemberLook } from "./member-looks.ts";
import { MessageFlight, type Point } from "./message-flight.tsx";
import { officeHits, officeLayout, OfficeScene } from "./office-scene.tsx";
import { overBox, type Box } from "./over-box.ts";
import { isLetter, roomMembers, type RoomMember } from "./room-members.ts";
import { ROOM_WIDTH, RoomBackdrop } from "./room-wall.tsx";
import { useSeatLabel } from "./use-seat-label.ts";
import { useToolLabel } from "./use-tool-label.ts";

const FADE_MS = 320;
const noFlights = () => null;

const fadeIn = stylex.keyframes({
  "0%": { opacity: 0 },
  "100%": { opacity: 1 },
});

const styles = stylex.create({
  frame: { position: "relative" },
  // In a container of size, the room also fits its height.
  fit: (inlineSize: string) => ({ inlineSize, marginInline: "auto" }),
  backdrop: {
    position: "absolute",
    inset: 0,
    inlineSize: "100%",
    blockSize: "100%",
    overflow: "visible",
    pointerEvents: "none",
  },
  over: {
    position: "absolute",
    insetBlockStart: space._2,
    insetInlineStart: space._2,
  },
  room: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    inlineSize: "100%",
  },
  shape: (width: number, height: number) => ({
    aspectRatio: `${String(width)} / ${String(height)}`,
  }),
  layer: { position: "absolute", inset: 0 },
  hits: { position: "absolute", inset: 0 },
  hit: { cursor: "pointer" },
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

const ROLE_ORDER = ["pm", "risk"];

function roleRank(seat: RoomSeat): number {
  const rank = ROLE_ORDER.indexOf(seat.role);
  return rank === -1 ? ROLE_ORDER.length : rank;
}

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
 * The team of a session, in pixel scenes drawn as Buddy is: the
 * office while they work apart, each at a desk with a laptop that is lit
 * while it is in a turn and a bubble that shows the tool it uses, and the
 * meeting room around a long table while the portfolio manager holds a
 * meeting. It shows who speaks, who sent a message to whom, and whose hand
 * is up; the scenes cross-fade when a meeting starts or ends. The board of
 * the office says when the session is over.
 */
export function SessionRoom({
  seats: team,
  looks,
  room,
  now,
  working,
  atMost,
  over,
  bleed = false,
  fit = false,
  onMember,
}: {
  /** The team now, oldest first. */
  seats: readonly RoomSeat[];
  /** How each seat looks, kept for good from the order of hire. */
  looks: ReadonlyMap<string, MemberLook>;
  room: RoomState;
  /** The entry being shown as happening now. */
  now: RecordLine | null;
  /** The seats in a turn, each with the tool it called last in the turn, null before its first call. Null when it is not known: everyone is then drawn neither at work nor idle. */
  working: ReadonlyMap<string, string | null> | null;
  /** The largest team the session reaches, whose height the room keeps from the start. */
  atMost?: number;
  /** What stands over the top-start corner of the room, such as whether it is live. */
  over?: ReactNode;
  /** Whether the wall and the floor run on past the drawing, for a stage that shows more of the room. */
  bleed?: boolean;
  /** Whether the room also fits the height of its container, which must then be a container of size. */
  fit?: boolean;
  /** Called when the reader taps a member, with the element tapped. */
  onMember?: (seatId: string, from: HTMLElement) => void;
}) {
  const reducedMotion = useReducedMotion();
  const seatLabel = useSeatLabel();
  const toolLabel = useToolLabel();
  const meetingText = t({ en: "Meeting", zh: "开会中" });
  const apartText = t({ en: "Working", zh: "各自工作" });
  const closedText = t({ en: "Done for now", zh: "已收工" });
  const cutOffText = t({ en: "Cut off", zh: "中断了" });
  const teamText = t({
    en: "The team: {count} members.",
    zh: "团队共 {count} 人。",
  }).replace("{count}", String(team.length));
  const workingText = t({ en: "At work: {who}.", zh: "正在工作：{who}。" });
  const doingText = t({ en: "{seat} ({doing})", zh: "{seat}（{doing}）" });
  const separator = t({ en: ", ", zh: "、" });
  const openText = t({
    en: "Open {seat}'s transcript",
    zh: "打开{seat}的完整记录",
  });

  const seats = team.toSorted((a, b) => roleRank(a) - roleRank(b));
  const officeText =
    room.over === undefined
      ? apartText
      : room.over === "closed"
        ? closedText
        : cutOffText;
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
    const tool = working?.get(seat.id);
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
  const layers: ("meeting" | "office")[] =
    shown.leaving === null ? [scene] : [shown.leaving, scene];

  const drawing = (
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
              board={officeText}
              nowKey={nowKey}
              flights={layer === scene ? flights : noFlights}
            />
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div
      css={[
        styles.frame,
        fit &&
          styles.fit(
            `min(100%, calc(100cqb * ${String(ROOM_WIDTH / height)}))`,
          ),
      ]}
    >
      {bleed
        ? layers.map((layer) => (
            <svg
              key={layer}
              aria-hidden
              viewBox={`0 0 ${String(ROOM_WIDTH)} ${String(height)}`}
              css={[
                styles.backdrop,
                layer === scene && shown.leaving !== null && styles.fadeIn,
              ]}
            >
              <RoomBackdrop kind={layer} height={height} />
            </svg>
          ))
        : null}
      {drawing}
      {onMember === undefined ? null : (
        <div css={styles.hits}>
          {(scene === "meeting"
            ? meetingHits(meeting)
            : officeHits(office)
          ).map(({ member, box: hit }) => (
            <button
              key={member.id}
              type="button"
              aria-label={openText.replace("{seat}", member.label)}
              css={[
                buttonReset.base,
                a11y.focusRing,
                styles.hit,
                overBox(hit, box),
              ]}
              onClick={({ currentTarget }) => {
                onMember(member.id, currentTarget);
              }}
            />
          ))}
        </div>
      )}
      {over == null ? null : <div css={styles.over}>{over}</div>}
    </div>
  );
}
