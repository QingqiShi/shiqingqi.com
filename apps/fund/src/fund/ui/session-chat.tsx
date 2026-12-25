"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { useRef, useState } from "react";
import { useListCallbackRef, type RowComponentProps } from "react-window";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { AgentLook } from "./agent-looks.ts";
import { ChatLine, LineBody } from "./chat-line.tsx";
import { DecisionCard } from "./decision-card.tsx";
import { RowBox, RowList } from "./row-list.tsx";
import { displayTime } from "./session-label.ts";
import type { StartedSubagent } from "./transcript-rows.ts";
import { useAgentLabel, useSubagentKind } from "./use-agent-label.ts";
import { useAgentName } from "./use-agent-name.ts";
import { useFollowEnd } from "./use-follow-end.ts";
import { useKindName } from "./use-kind-name.ts";
import type { ChatItem } from "./work-items.ts";
import {
  OpenedWork,
  WorkAskedAgain,
  WorkSent,
  WorkWords,
} from "./work-words.tsx";

/** The estimated row height, for rows that are not rendered yet. */
const DEFAULT_ROW_HEIGHT = 108;
/** Words of one agent within this time of each other stand under one heading. */
const TOGETHER_MS = 60_000;
const BESIDE = "@container (width >= 46rem)";

const pop = stylex.keyframes({
  "0%": { opacity: 0, transform: "translateY(0.75rem) scale(0.96)" },
  "100%": { opacity: 1, transform: "none" },
});
const styles = stylex.create({
  panel: {
    position: "relative",
    minInlineSize: 0,
    overflow: "hidden",
    minBlockSize: { default: "11rem", [BESIDE]: 0 },
  },
  log: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
  },
  cell: { paddingInline: space._3, paddingBlockEnd: rhythm.item },
  firstCell: { paddingBlockStart: space._3 },
  fresh: {
    transformOrigin: "0 0",
    animationName: {
      default: pop,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "320ms",
    animationTimingFunction: "ease-out",
  },
  awaits: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeContent: "center",
    paddingInline: space._6,
    pointerEvents: "none",
  },
  newer: {
    position: "absolute",
    insetBlockEnd: space._3,
    insetInline: 0,
    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  },
  newerButton: { pointerEvents: "auto" },
});

/**
 * A session as a chat, oldest first: a bubble for what an agent said to
 * others, and for what the manager and its sub-agents thought and wrote; a
 * card for each judgement and order; and a quiet line for every other entry.
 * The newest entry is at the end. The chat follows it, unless the reader has
 * scrolled up: then a button shows how many entries came since. A long
 * message shows its start, and opens in full when the reader taps it.
 */
export function SessionChat({
  entries,
  looks,
  agents,
  fresh,
  awaitsWork,
  teamSessionId,
  onSubagent,
  onOpenChange,
}: {
  entries: readonly ChatItem[];
  looks: ReadonlyMap<string, AgentLook>;
  /** Every agent of the fund, to look up each agent's name. */
  agents: readonly RoomAgent[];
  /** The id of the entry that is happening now. It comes in with an animation. */
  fresh: string | null;
  /** Whether the manager works and nothing that it did shows yet. */
  awaitsWork: boolean;
  teamSessionId: string;
  /** Called when the reader taps a sub-agent that the manager sent, with the element tapped. */
  onSubagent: (subagent: StartedSubagent, from: HTMLElement) => void;
  /** Called with true when a message opens in full, and with false when it closes. */
  onOpenChange?: (open: boolean) => void;
}) {
  const [list, setList] = useListCallbackRef(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [opened, setOpened] = useState<ChatItem | null>(null);
  const liftedRef = useRef<HTMLElement | null>(null);
  const kindName = useKindName();
  const agentName = useAgentName({});
  const agentLabel = useAgentLabel();
  const nameOf = (id: string) => {
    const agent = agents.find((candidate) => candidate.id === id);
    return agent === undefined ? agentName(id) : agentLabel(agent);
  };
  const locale = useLocale();
  const count = entries.length;
  const newest = t({ en: "{n} new", zh: "{n} 条新消息" });

  const { toEnd, unseen } = useFollowEnd(
    list,
    scroller,
    entries.map(({ id }) => id),
  );
  const open = (entry: ChatItem, from: HTMLElement) => {
    liftedRef.current = from;
    setOpened(entry);
    onOpenChange?.(true);
  };
  const close = () => {
    setOpened(null);
    onOpenChange?.(false);
  };
  const subagentKind = useSubagentKind();
  const manager = t({ en: "Portfolio manager", zh: "基金经理" });
  const speakerOf = ({ line, work }: ChatItem) =>
    line !== null
      ? nameOf(line.agent)
      : work.kind === "words" && work.subagent !== null
        ? subagentKind(work.subagent.type)
        : manager;

  return (
    <div css={[cardSurface.base, styles.panel]}>
      <div
        css={styles.log}
        role="log"
        aria-label={t({ en: "Session log", zh: "工作日志" })}
      >
        <RowList
          listRef={setList}
          scroller={scroller}
          scrollerRef={setScroller}
          rowComponent={ChatRow}
          rowCount={count}
          defaultRowHeight={DEFAULT_ROW_HEIGHT}
          rowKey={rowKey}
          rowProps={{
            entries,
            looks,
            nameOf,
            kindName,
            locale,
            fresh,
            teamSessionId,
            speakerOf,
            onSubagent,
            onOpen: open,
          }}
        />
      </div>
      {awaitsWork ? (
        <div css={styles.awaits}>
          <Text as="p" look="bodySmall" tone="muted" align="center">
            {t({
              en: "The manager's thoughts, the research it sends for and its decisions show up as it works.",
              zh: "经理在想什么、派谁去查什么、定了什么，会陆续出现在这里。",
            })}
          </Text>
        </div>
      ) : null}
      {unseen > 0 ? (
        <div css={styles.newer}>
          <Button
            size="sm"
            look="primary"
            icon={<ArrowDownIcon weight="bold" />}
            css={styles.newerButton}
            onClick={toEnd}
          >
            {newest.replace("{n}", String(unseen))}
          </Button>
        </div>
      ) : null}
      <Sheet
        isOpen={opened !== null}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={opened === null ? "" : speakerOf(opened)}
        liftFrom={() => liftedRef.current}
      >
        {opened === null ? null : opened.line === null ? (
          <OpenedWork
            work={opened.work}
            time={displayTime(new Date(opened.happenedAt), locale)}
          />
        ) : (
          <div css={stack.item}>
            <Text as="p" look="bodySmall" tone="muted">
              {`${displayTime(new Date(opened.happenedAt), locale)} · ${kindName(opened.line.kind)}`}
            </Text>
            <LineBody line={opened.line} />
          </div>
        )}
      </Sheet>
    </div>
  );
}

interface ChatRowProps {
  entries: readonly ChatItem[];
  looks: ReadonlyMap<string, AgentLook>;
  nameOf: (id: string) => string;
  kindName: (kind: string) => string;
  locale: ReturnType<typeof useLocale>;
  fresh: string | null;
  teamSessionId: string;
  speakerOf: (entry: ChatItem) => string;
  onSubagent: (subagent: StartedSubagent, from: HTMLElement) => void;
  onOpen: (entry: ChatItem, from: HTMLElement) => void;
}

function rowKey(index: number, { entries }: ChatRowProps) {
  return entries[index].id;
}

function ChatRow({
  ariaAttributes,
  style,
  index,
  entries,
  looks,
  nameOf,
  kindName,
  locale,
  fresh,
  teamSessionId,
  speakerOf,
  onSubagent,
  onOpen,
}: RowComponentProps<ChatRowProps>) {
  const entry = entries[index];
  const before = index === 0 ? null : entries[index - 1];
  const time = displayTime(new Date(entry.happenedAt), locale);
  const open = (from: HTMLElement) => {
    onOpen(entry, from);
  };
  return (
    <RowBox ariaAttributes={ariaAttributes} style={style}>
      <div
        css={[
          styles.cell,
          index === 0 && styles.firstCell,
          entry.id === fresh && styles.fresh,
        ]}
      >
        {entry.line !== null ? (
          <ChatLine
            line={entry.line}
            before={before?.line ?? null}
            look={looks.get(entry.line.agent)}
            nameOf={nameOf}
            kindName={kindName}
            time={time}
            onOpen={open}
          />
        ) : entry.work.kind === "words" ? (
          <WorkWords
            words={entry.work}
            grouped={
              before?.work?.kind === "words" &&
              before.work.subagent?.id === entry.work.subagent?.id &&
              entry.happenedAt - before.happenedAt < TOGETHER_MS
            }
            speaker={speakerOf(entry)}
            time={time}
            onOpen={open}
          />
        ) : entry.work.kind === "sent" ? (
          <WorkSent
            subagent={entry.work.subagent}
            time={time}
            onSubagent={onSubagent}
          />
        ) : entry.work.kind === "askedAgain" ? (
          <WorkAskedAgain message={entry.work.text} time={time} onOpen={open} />
        ) : (
          <DecisionCard
            decision={entry.work.decision}
            time={time}
            teamSessionId={teamSessionId}
            onOpen={open}
          />
        )}
      </div>
    </RowBox>
  );
}
