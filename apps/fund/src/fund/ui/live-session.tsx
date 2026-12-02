"use client";

import { ArrowUpIcon } from "@phosphor-icons/react/dist/ssr/ArrowUp";
import { ChatsIcon } from "@phosphor-icons/react/dist/ssr/Chats";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { headerControlsTokens } from "@tuja/ui/components/header-controls.stylex";
import { Section } from "@tuja/ui/components/section";
import { StatusDot } from "@tuja/ui/components/status-dot";
import {
  StickyControlGroup,
  StickyControls,
} from "@tuja/ui/components/sticky-controls";
import { Text } from "@tuja/ui/components/text";
import { useReducedMotion } from "@tuja/ui/motion/use-reduced-motion";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LiveActivity } from "../views/load-live-activity.ts";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { fetchLiveRecord } from "./fetch-live-record.ts";
import { memberLooks } from "./member-looks.ts";
import { RecordList, useKindName } from "./record-list.tsx";
import { roomOf } from "./room-of.ts";
import { SessionRoom } from "./session-room.tsx";
import { useSeatLabel } from "./use-seat-label.ts";
import { useSeatName } from "./use-seat-name.ts";

const POLL_MS = 2_000;
const STEP_MS = 900;
const NOW_MS = 5_000;
const BACKLOG = 6;
const REFRESH_AGAIN_MS = 10_000;
const ROOM_IN_VIEW = 0.5;
const QUIET_S = 60;
const NO_ONE: ReadonlyMap<string, string | null> = new Map();
const ROLE_ORDER = ["pm", "risk"];

const styles = stylex.create({
  status: {
    insetBlockStart: `calc(${headerControlsTokens.clearance} + ${space._1})`,
  },
});

function roleRank(seat: RoomSeat): number {
  const rank = ROLE_ORDER.indexOf(seat.role);
  return rank === -1 ? ROLE_ORDER.length : rank;
}

/** Who is at work, and for how many whole minutes the runner has reported nothing. */
interface Activity {
  quietMinutes: number;
  working: LiveActivity["working"];
}

function activityOf(live: LiveActivity | null): Activity | null {
  return live === null
    ? null
    : {
        quietMinutes:
          live.quietFor < QUIET_S ? 0 : Math.floor(live.quietFor / 60),
        working: live.working.toSorted((a, b) => a.seat.localeCompare(b.seat)),
      };
}

function sameTeam(a: readonly RoomSeat[], b: readonly RoomSeat[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (seat, index) =>
        seat.id === b[index].id && seat.dismissed === b[index].dismissed,
    )
  );
}

/**
 * A session while the team works: the room, and under it the record with
 * the newest entry first. It asks the site for new entries every two
 * seconds and plays them one at a time; while the room is scrolled out of
 * view it holds them, so nothing moves under a reader further down.
 */
export function LiveSession({
  meetingId,
  record,
  seats: firstSeats,
  orders,
  activity: firstActivity,
  seatNames,
  children,
}: {
  meetingId: string;
  record: RecordLine[];
  seats: RoomSeat[];
  /** The stamp of the session's orders that the page was rendered with. */
  orders: string;
  /** Who is at work as the runner reports it; null when it reports nothing. */
  activity: LiveActivity | null;
  seatNames: SeatNames;
  /** What stands between the room and the record. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const [shown, setShown] = useState(record);
  const [seats, setSeats] = useState(firstSeats);
  const [now, setNow] = useState<RecordLine | null>(null);
  const [activity, setActivity] = useState(() => activityOf(firstActivity));
  const [held, setHeld] = useState(0);
  const [ended, setEnded] = useState(false);
  const reducedMotion = useReducedMotion();
  const roomRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef({
    queue: Array.of<RecordLine>(),
    last: record.at(-1)?.position ?? 0,
    orders,
    ended: false,
    refreshedAt: 0,
    inView: true,
    nowSince: 0,
  });

  useEffect(() => {
    const state = liveRef.current;
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const answer = await fetchLiveRecord(meetingId, state.last);
      busy = false;
      if (answer === null) return;
      const unseen = answer.record.filter((line) => line.position > state.last);
      const newest = unseen.at(-1);
      if (newest !== undefined) {
        state.last = newest.position;
        state.queue.push(...unseen);
        if (!state.inView) setHeld(state.queue.length);
      }
      const team = answer.seats;
      setSeats((current) => (sameTeam(current, team) ? current : team));
      const heard = activityOf(answer.activity);
      setActivity((current) =>
        JSON.stringify(current) === JSON.stringify(heard) ? current : heard,
      );
      state.ended = answer.status !== "open";
      setEnded(state.ended);
      if (answer.orders !== state.orders) {
        state.orders = answer.orders;
        router.refresh();
      }
    };
    const onVisible = () => {
      void poll();
    };
    const timer = setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [meetingId, router]);

  useEffect(() => {
    const state = liveRef.current;
    const timer = setInterval(() => {
      if (!state.inView) return;
      if (state.queue.length === 0) {
        if (state.ended && Date.now() - state.refreshedAt > REFRESH_AGAIN_MS) {
          state.refreshedAt = Date.now();
          router.refresh();
        } else if (
          state.nowSince !== 0 &&
          Date.now() - state.nowSince > NOW_MS
        ) {
          state.nowSince = 0;
          setNow(null);
        }
        return;
      }
      const played = state.queue.splice(
        0,
        state.queue.length > BACKLOG ? state.queue.length : 1,
      );
      state.nowSince = Date.now();
      setShown((lines) => [...lines, ...played]);
      setNow(played.at(-1) ?? null);
    }, STEP_MS);
    return () => {
      clearInterval(timer);
    };
  }, [router]);

  useEffect(() => {
    const element = roomRef.current;
    if (element === null) return;
    const state = liveRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        state.inView = entry.intersectionRatio >= ROOM_IN_VIEW;
        setHeld(state.inView ? 0 : state.queue.length);
      },
      { threshold: ROOM_IN_VIEW },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const names: SeatNames = {
    ...seatNames,
    ...Object.fromEntries(seats.map((seat) => [seat.id, seat.name])),
  };
  const seatName = useSeatName(names);
  const seatLabel = useSeatLabel();
  const kindName = useKindName();
  const waiting = t({
    en: "Waiting for the next thing to happen.",
    zh: "等待下一条动态。",
  });
  const everyone = t({ en: "everyone", zh: "全体成员" });
  const separator = t({ en: ", ", zh: "、" });
  const fromTo = t({ en: "{from} to {to}", zh: "{from} → {to}" });
  const liveText = t({
    en: "Live. The newest is first.",
    zh: "实时更新，最新的在最上面。",
  });
  const heldText = t({ en: "{count} new", zh: "{count} 条新动态" });
  const endedText = t({
    en: "The session has ended",
    zh: "这次工作已结束",
  });
  const quietText = t({
    en: "The team's program has reported nothing for {minutes} min. It may have stopped.",
    zh: "团队程序已有 {minutes} 分钟没有消息，可能已经停下。",
  });
  const quiet = !ended && activity !== null && activity.quietMinutes > 0;
  const working =
    activity === null || quiet || ended
      ? NO_ONE
      : new Map(activity.working.map(({ seat, tool }) => [seat, tool]));
  const toRoom = () => {
    roomRef.current?.scrollIntoView({
      block: "center",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  const team = seats
    .filter((seat) => !seat.dismissed)
    .sort((a, b) => roleRank(a) - roleRank(b));
  const room = roomOf(shown, seats.find((seat) => seat.role === "pm")?.id);
  const labelOf = (id: string) => {
    const seat = seats.find((candidate) => candidate.id === id);
    return seat === undefined ? seatName(id) : seatLabel(seat);
  };
  const addressees =
    now === null
      ? ""
      : now.toEveryone
        ? everyone
        : now.toSeats.map(labelOf).join(separator);
  const caption =
    now === null
      ? waiting
      : `${
          addressees === "" ||
          now.toEveryone ||
          now.kind === "hired" ||
          now.kind === "dismissed"
            ? labelOf(now.seat)
            : fromTo
                .replace("{from}", labelOf(now.seat))
                .replace("{to}", addressees)
        } · ${kindName(now.kind)}`;

  return (
    <>
      <div ref={roomRef}>
        <Card>
          <div css={stack.item}>
            <SessionRoom
              seats={team}
              looks={memberLooks(seats)}
              room={room}
              now={now}
              working={working}
              activityKnown={activity !== null && !quiet && !ended}
            />
            <Text
              as="p"
              look="bodySmall"
              tone="muted"
              align="center"
              lines={1}
              aria-live="polite"
            >
              {caption}
            </Text>
            {quiet ? (
              <Text as="p" look="bodySmall" tone="warning" align="center">
                {quietText.replace("{minutes}", String(activity.quietMinutes))}
              </Text>
            ) : null}
          </div>
        </Card>
      </div>
      {children}
      <Section
        level={2}
        look="heading"
        title={t({ en: "Record", zh: "发言记录" })}
      >
        <StickyControls css={styles.status}>
          <StickyControlGroup>
            {held > 0 || ended ? (
              <Button
                look="primary"
                size="sm"
                icon={<ArrowUpIcon weight="bold" />}
                onClick={toRoom}
              >
                {held > 0
                  ? heldText.replace("{count}", String(held))
                  : endedText}
              </Button>
            ) : (
              <div css={row.tight}>
                <StatusDot intent="success" />
                <Text as="span" look="bodySmall" tone="muted">
                  {liveText}
                </Text>
              </div>
            )}
          </StickyControlGroup>
        </StickyControls>
        {shown.length === 0 ? (
          <EmptyState
            icon={<ChatsIcon weight="bold" />}
            title={t({ en: "Nothing said yet", zh: "还没有发言" })}
          />
        ) : (
          <RecordList entries={[...shown].reverse()} seatNames={names} />
        )}
      </Section>
    </>
  );
}
