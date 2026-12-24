"use client";

import * as stylex from "@stylexjs/stylex";
import { Card } from "@tuja/ui/components/card";
import { tabViewTokens } from "@tuja/ui/components/tab-view.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { controlHeight, rhythm, safeArea, space } from "@tuja/ui/tokens.stylex";
import { useRef, useState, type ReactNode } from "react";
import type { MeetingState } from "../message-log/meeting-state-of.ts";
import type { AgentContext } from "../runner-events/agent-context-of.ts";
import type { Subagents } from "../runner-events/step-subagents.ts";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { agentLooks } from "./agent-looks.ts";
import { SessionChat } from "./session-chat.tsx";
import { SessionRoom } from "./session-room.tsx";
import type { StartedSubagent } from "./transcript-rows.ts";
import { TranscriptSheet, type Opened } from "./transcript-sheet.tsx";
import { useAgentLabel, useSubagentKind } from "./use-agent-label.ts";
import { useAgentName } from "./use-agent-name.ts";
import type { ChatItem } from "./work-items.ts";

const BESIDE = "@container (width >= 46rem)";
/** A phone held upright, where the room spans the screen and its wall runs up to the top. */
const UPRIGHT = "@media (max-aspect-ratio: 3/4)";
/** The distance from the top of the screen to the floating back link of a flush screen. */
const BACK_LINK_TOP = `calc(${space._4} + ${safeArea.blockStart})`;
// The width of the floating back link with its label, "Summary" or "小结",
// and a gap. Text beside it that needs more room wraps, and the header grows.
const BACK_LINK_RESERVE = "7rem";
const CHAT_INLINE_SIZE = "clamp(18rem, 30%, 24rem)";
const FADE_MS = 320;

const styles = stylex.create({
  frame: { containerType: "inline-size" },
  // Beside the chat, the stage is the room: its wall and floor fill the
  // screen, and the chat sits in it at the inline end.
  stage: {
    position: "relative",
    display: "grid",
    gridTemplateAreas: {
      default: '"header" "room" "chat"',
      [BESIDE]: '"header header" "room chat"',
    },
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [BESIDE]: `minmax(0, 1fr) ${CHAT_INLINE_SIZE}`,
    },
    gridTemplateRows: {
      default: "auto auto minmax(0, 1fr)",
      [BESIDE]: "auto minmax(0, 1fr)",
    },
    columnGap: rhythm.item,
    minBlockSize: {
      default: `calc(100dvh - ${tabViewTokens.barClearance})`,
      [BESIDE]: 0,
    },
    blockSize: { default: "auto", [BESIDE]: "100dvh" },
    paddingInlineStart: { default: 0, [BESIDE]: pageGutter.inlineStart },
    paddingInlineEnd: { default: 0, [BESIDE]: pageGutter.inlineEnd },
    paddingBlockEnd: { default: 0, [BESIDE]: pageGutter.inlineEnd },
    overflow: { default: "visible", [BESIDE]: "clip" },
  },
  // The header shares the line of the floating back link, at its end.
  header: {
    gridArea: "header",
    position: "relative",
    isolation: "isolate",
    zIndex: 1,
    display: "grid",
    alignContent: "center",
    justifyItems: "end",
    rowGap: rhythm.inline,
    boxSizing: "border-box",
    minBlockSize: `calc(${BACK_LINK_TOP} + ${controlHeight.md} + ${space._2})`,
    paddingBlockStart: BACK_LINK_TOP,
    paddingBlockEnd: space._2,
    paddingInlineStart: {
      default: `calc(${pageGutter.inlineStart} + ${BACK_LINK_RESERVE})`,
      [BESIDE]: BACK_LINK_RESERVE,
    },
    paddingInlineEnd: { default: pageGutter.inlineEnd, [BESIDE]: 0 },
    textAlign: "end",
  },
  wall: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    display: {
      default: "none",
      [UPRIGHT]: { default: "block", [BESIDE]: "none" },
    },
    transitionProperty: "opacity",
    transitionDuration: {
      default: `${String(FADE_MS)}ms`,
      [motionConstants.REDUCED_MOTION]: "0s",
    },
    transitionTimingFunction: "ease-out",
  },
  // The stripes of `RoomWall`: 12 of every 24 units of its width, from its left edge.
  officeWall: {
    backgroundColor: "light-dark(#F6EEDF, #2A2621)",
    backgroundImage:
      "repeating-linear-gradient(90deg, light-dark(#EFE3CD, #25211D) 0 calc(100% / 30), transparent calc(100% / 30) calc(100% / 15))",
  },
  meetingWall: {
    backgroundColor: "light-dark(#EAF0F1, #23272A)",
    backgroundImage:
      "repeating-linear-gradient(90deg, light-dark(#E0E8EA, #1F2326) 0 calc(100% / 30), transparent calc(100% / 30) calc(100% / 15))",
  },
  hidden: { opacity: 0 },
  screen: {
    gridArea: "room",
    display: "flex",
    flexDirection: "column",
    gap: 0,
    minBlockSize: 0,
    borderRadius: 0,
    borderInlineStartWidth: 0,
    borderInlineEndWidth: 0,
    borderBlockStartWidth: 0,
    borderBlockEndWidth: { default: null, [BESIDE]: 0 },
    backgroundColor: { default: null, [BESIDE]: "transparent" },
  },
  picture: {
    position: "relative",
    inlineSize: "100%",
    maxInlineSize: { default: "75dvh", [BESIDE]: "none" },
    marginInline: "auto",
    overflow: { default: "hidden", [BESIDE]: "visible" },
    flexGrow: { default: 0, [BESIDE]: 1 },
    minBlockSize: 0,
    containerType: { default: "normal", [BESIDE]: "size" },
  },
  under: {
    paddingBlock: { default: space._3, [BESIDE]: 0 },
    paddingBlockStart: { default: space._3, [BESIDE]: rhythm.item },
    paddingInlineStart: { default: pageGutter.inlineStart, [BESIDE]: 0 },
    paddingInlineEnd: { default: pageGutter.inlineEnd, [BESIDE]: 0 },
  },
  chat: {
    gridArea: "chat",
    position: "relative",
    zIndex: 1,
    display: "grid",
    paddingBlockStart: { default: rhythm.item, [BESIDE]: 0 },
    paddingBlockEnd: {
      default: `max(${pageGutter.inlineEnd}, env(safe-area-inset-bottom))`,
      [BESIDE]: 0,
    },
    paddingInlineStart: { default: pageGutter.inlineStart, [BESIDE]: 0 },
    paddingInlineEnd: { default: pageGutter.inlineEnd, [BESIDE]: 0 },
  },
});

/**
 * A session being watched, live or replayed: the room, what happens now, the
 * chat, and whatever is shown over or under the room. It fills the screen
 * edge to edge, in a flush `NavigationStack`. On a phone held upright, the
 * room's wall runs up behind the page's header to the top of the screen. On a
 * wider screen, the room fills the screen and the chat sits in it.
 */
export function SessionStage({
  teamSessionId,
  until = null,
  agents,
  team,
  entries,
  meetingState,
  now,
  fresh,
  awaitsWork = false,
  working,
  contexts,
  subagents,
  atMost,
  header,
  over,
  children,
  onReading,
}: {
  teamSessionId: string;
  /** In a replay, the time of the playhead. An agent's transcript shows entries up to that time. */
  until?: number | null;
  /** The page's heading, one line per child. On a phone it sits at the end of the back link's line, over the room's wall. */
  header: ReactNode;
  /** Every agent of the fund, oldest first, for how each one looks and is named. */
  agents: readonly RoomAgent[];
  /** The agents on the team now. */
  team: readonly RoomAgent[];
  entries: readonly ChatItem[];
  meetingState: MeetingState;
  /** The entry being shown as happening now. */
  now: MessageLogLine | null;
  /** The id of the entry that comes into the chat with an animation. */
  fresh: string | null;
  /** Whether the manager works and nothing that it did shows yet. */
  awaitsWork?: boolean;
  /** The agents in a turn, each with the tool it called last; null when it is not known. */
  working: ReadonlyMap<string, string | null> | null;
  /** How full each agent's context window is, by agent. */
  contexts: Readonly<Partial<Record<string, AgentContext>>>;
  /** The sub-agents at work. */
  subagents: Subagents;
  /** The most desks the session needs at once, so that the room keeps one height. */
  atMost?: number;
  /** Shown over the top corner of the room, such as whether the session is live. */
  over?: ReactNode;
  /** Shown under the room, such as a player. */
  children?: ReactNode;
  /** Whether the reader has a message open. */
  onReading?: (reading: boolean) => void;
}) {
  const looks = agentLooks(agents);
  const agentName = useAgentName({});
  const agentLabel = useAgentLabel();
  const nameOf = (id: string) => {
    const agent = agents.find((candidate) => candidate.id === id);
    return agent === undefined ? agentName(id) : agentLabel(agent);
  };
  const subagentKind = useSubagentKind();
  const [opened, setOpened] = useState<Opened | null>(null);
  const tappedRef = useRef<HTMLElement | null>(null);
  const openSubagent = (
    { id, type, about }: StartedSubagent,
    from: HTMLElement,
  ) => {
    tappedRef.current = from;
    setOpened({ agent: id, name: subagentKind(type), task: about });
  };
  return (
    <div css={styles.frame}>
      <div css={styles.stage}>
        <div css={styles.header}>
          <div
            aria-hidden
            css={[
              styles.wall,
              styles.officeWall,
              meetingState.meeting && styles.hidden,
            ]}
          />
          <div
            aria-hidden
            css={[
              styles.wall,
              styles.meetingWall,
              !meetingState.meeting && styles.hidden,
            ]}
          />
          {header}
        </div>
        <Card padding="none" css={styles.screen}>
          <div css={styles.picture}>
            <SessionRoom
              agents={team}
              looks={looks}
              meetingState={meetingState}
              now={now}
              working={working}
              contexts={contexts}
              subagents={subagents}
              atMost={atMost}
              over={over}
              bleed
              fit
              onAgent={(agentId, from) => {
                if (agentId in subagents) {
                  openSubagent(subagents[agentId], from);
                  return;
                }
                tappedRef.current = from;
                setOpened({ agent: agentId, name: nameOf(agentId) });
              }}
            />
          </div>
          {children == null ? null : <div css={styles.under}>{children}</div>}
        </Card>
        <div css={styles.chat}>
          <SessionChat
            entries={entries}
            looks={looks}
            agents={agents}
            fresh={fresh}
            awaitsWork={awaitsWork}
            teamSessionId={teamSessionId}
            onSubagent={openSubagent}
            onOpenChange={onReading}
          />
        </div>
      </div>
      <TranscriptSheet
        teamSessionId={teamSessionId}
        opened={opened}
        onOpen={setOpened}
        looks={looks}
        nameOf={nameOf}
        until={until}
        context={opened === null ? undefined : contexts[opened.agent]}
        liftFrom={() => tappedRef.current}
        onClose={() => {
          setOpened(null);
        }}
      />
    </div>
  );
}
