"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import { useEffect, useRef, useState, type UIEvent } from "react";
import {
  List,
  useDynamicRowHeight,
  useListCallbackRef,
  type RowComponentProps,
} from "react-window";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { useTeamTexts } from "#src/translation/use-team-texts.ts";
import { isEmptyBody } from "../message-log/empty-body.ts";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import type { AgentLook } from "./agent-looks.ts";
import { AgentPortrait } from "./agent-sprite.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { plainText } from "./plain-text.ts";
import { displayTime } from "./session-label.ts";
import { useAgentLabel } from "./use-agent-label.ts";
import { useAgentName } from "./use-agent-name.ts";
import { useKindName } from "./use-kind-name.ts";

/** The longest message, in characters, that a bubble shows in full. */
const WHOLE = 220;
/** The estimated row height, for rows that are not rendered yet. */
const DEFAULT_ROW_HEIGHT = 108;
const BUBBLES = new Set([
  "said",
  "private_message",
  "report",
  "statement",
  "reply",
]);
const BESIDE = "@container (width >= 46rem)";
/** The kinds whose body an agent wrote. The server writes the others. */
const TEAM_KINDS = new Set([
  "said",
  "private_message",
  "report",
  "statement",
  "reply",
  "note",
  "hand",
  "hand_down",
  "meeting_start",
  "meeting_end",
  "hired",
  "dismissed",
  "reminder_cancelled",
]);

function teamWrote(line: MessageLogLine): boolean {
  return TEAM_KINDS.has(line.kind) && !isEmptyBody(line.body);
}

function LineBody({ line }: { line: MessageLogLine }) {
  return teamWrote(line) ? (
    <TeamMarkdown>{line.body}</TeamMarkdown>
  ) : (
    <MarkdownText>{line.body}</MarkdownText>
  );
}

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
  list: { overflowAnchor: "none" },
  cell: { paddingInline: space._3, paddingBlockEnd: rhythm.item },
  firstCell: { paddingBlockStart: space._3 },
  row: { display: "flex", alignItems: "flex-start", gap: rhythm.tight },
  avatar: {
    inlineSize: "2.5rem",
    blockSize: "2.5rem",
    flexShrink: 0,
  },
  body: { minInlineSize: 0, flexGrow: 1, alignItems: "flex-start" },
  bubble: {
    textAlign: "start",
    maxInlineSize: "100%",
    paddingBlock: space._2,
    paddingInline: space._3,
  },
  // Safari 27 gives an inline-level button the height of its whole text when
  // `lines` clamps that text, so the button must be a flex item.
  event: { display: "flex", justifyContent: "center", textAlign: "center" },
  eventButton: { maxInlineSize: "100%" },
  fresh: {
    transformOrigin: "0 0",
    animationName: {
      default: pop,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "320ms",
    animationTimingFunction: "ease-out",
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

/** One entry of the chat. */
export interface ChatItem {
  line: MessageLogLine;
  /** The instant at which it happened. */
  happenedAt: number;
}

/**
 * A session's message log as a chat, oldest first: a bubble for what an agent
 * said to others, and a quiet line for every other entry. The newest entry is
 * at the end. The chat follows it, unless the reader has scrolled up: then a
 * button shows how many entries came since. A long message shows its start,
 * and opens in full when the reader taps it.
 */
export function SessionChat({
  entries,
  looks,
  agents,
  fresh,
  onOpenChange,
}: {
  entries: readonly ChatItem[];
  looks: ReadonlyMap<string, AgentLook>;
  /** Every agent of the fund, to look up each agent's name. */
  agents: readonly RoomAgent[];
  /** The id of the entry that is happening now. It comes in with an animation. */
  fresh: string | null;
  /** Called with true when a message opens in full, and with false when it closes. */
  onOpenChange?: (open: boolean) => void;
}) {
  const [list, setList] = useListCallbackRef(null);
  const rowHeight = useDynamicRowHeight({
    defaultRowHeight: DEFAULT_ROW_HEIGHT,
  });
  const isPinnedRef = useRef(true);
  const prevScrollTopRef = useRef(0);
  const scrolledCountRef = useRef(0);
  const [seen, setSeen] = useState(entries.length);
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

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
    if (scrollTop < prevScrollTopRef.current) {
      isPinnedRef.current = false;
    }
    if (scrollHeight - scrollTop - clientHeight <= 1) {
      isPinnedRef.current = true;
    }
    prevScrollTopRef.current = scrollTop;
    if (isPinnedRef.current) setSeen(count);
  };

  useEffect(() => {
    const added = count - scrolledCountRef.current;
    scrolledCountRef.current = count;
    if (isPinnedRef.current && count > 0) {
      list?.scrollToRow({
        align: "end",
        behavior: added === 1 ? getScrollBehavior() : "instant",
        index: count - 1,
      });
    }
  }, [list, count]);
  useEffect(() => {
    if (isPinnedRef.current || count < seen) setSeen(count);
  }, [count, seen]);

  const open = (entry: ChatItem, from: HTMLElement) => {
    liftedRef.current = from;
    setOpened(entry);
    onOpenChange?.(true);
  };
  const close = () => {
    setOpened(null);
    onOpenChange?.(false);
  };
  const unseen = count - seen;

  return (
    <div css={[cardSurface.base, styles.panel]}>
      <div
        css={styles.log}
        role="log"
        aria-label={t({ en: "What was said", zh: "发言记录" })}
      >
        <List
          {...stylex.props(styles.list)}
          listRef={setList}
          onScroll={onScroll}
          rowComponent={ChatRow}
          rowCount={count}
          rowHeight={rowHeight}
          rowKey={rowKey}
          rowProps={{
            entries,
            looks,
            nameOf,
            kindName,
            locale,
            fresh,
            onOpen: open,
          }}
          tabIndex={0}
        />
      </div>
      {unseen > 0 ? (
        <div css={styles.newer}>
          <Button
            size="sm"
            look="primary"
            icon={<ArrowDownIcon weight="bold" />}
            css={styles.newerButton}
            onClick={() => {
              list?.scrollToRow({
                align: "end",
                behavior: "instant",
                index: count - 1,
              });
            }}
          >
            {newest.replace("{n}", String(unseen))}
          </Button>
        </div>
      ) : null}
      <Sheet
        isOpen={opened !== null}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={opened === null ? "" : nameOf(opened.line.agent)}
        liftFrom={() => liftedRef.current}
      >
        {opened === null ? null : (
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
  onOpen: (entry: ChatItem, from: HTMLElement) => void;
}

function rowKey(index: number, { entries }: ChatRowProps) {
  return entries[index].line.id;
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
  onOpen,
}: RowComponentProps<ChatRowProps>) {
  const entry = entries[index];
  return (
    <div {...ariaAttributes} style={style}>
      <div css={[styles.cell, index === 0 && styles.firstCell]}>
        <ChatEntry
          entry={entry}
          before={index === 0 ? null : entries[index - 1]}
          look={looks.get(entry.line.agent)}
          nameOf={nameOf}
          kindName={kindName}
          time={displayTime(new Date(entry.happenedAt), locale)}
          fresh={entry.line.id === fresh}
          onOpen={onOpen}
        />
      </div>
    </div>
  );
}

function ChatEntry({
  entry,
  before,
  look,
  nameOf,
  kindName,
  time,
  fresh,
  onOpen,
}: {
  entry: ChatItem;
  before: ChatItem | null;
  look: AgentLook | undefined;
  nameOf: (id: string) => string;
  kindName: (kind: string) => string;
  time: string;
  fresh: boolean;
  onOpen: (entry: ChatItem, from: HTMLElement) => void;
}) {
  const { line } = entry;
  const everyone = t({ en: "everyone", zh: "全体 agent" });
  const separator = t({ en: ", ", zh: "、" });
  const colon = t({ en: ": ", zh: "：" });
  const fullText = t({ en: "Read all {n} characters", zh: "全文 {n} 字" });
  const body =
    useTeamTexts(teamWrote(line) ? [line.body] : []).at(0)?.text ?? line.body;
  const text = plainText(body);
  const isBubble = BUBBLES.has(line.kind) && look !== undefined;
  const to = line.toEveryone
    ? everyone
    : line.toAgents.map(nameOf).join(separator);

  if (!isBubble) {
    const who = nameOf(line.agent);
    const readable = !isEmptyBody(line.body);
    const label = `${time} · ${who} · ${kindName(line.kind)}${
      line.kind === "hired" || line.kind === "dismissed" ? ` ${to}` : ""
    }`;
    return (
      <div css={[styles.event, fresh && styles.fresh]}>
        {readable ? (
          <button
            type="button"
            css={[buttonReset.base, styles.eventButton]}
            onClick={({ currentTarget }) => {
              onOpen(entry, currentTarget);
            }}
          >
            <Text as="span" look="caption" tone="muted" lines={1}>
              {`${label}${colon}${text}`}
            </Text>
          </button>
        ) : (
          <Text as="p" look="caption" tone="muted">
            {label}
          </Text>
        )}
      </div>
    );
  }

  const long = text.length > WHOLE;
  const grouped =
    before !== null &&
    before.line.agent === line.agent &&
    before.line.kind === line.kind &&
    before.line.toAgents.join() === line.toAgents.join();
  const bubble = long ? (
    <button
      type="button"
      css={[
        buttonReset.base,
        cardSurface.base,
        cardSurface.interactive,
        styles.bubble,
        stack.text,
      ]}
      onClick={({ currentTarget }) => {
        onOpen(entry, currentTarget);
      }}
    >
      <Text as="span" look="bodySmall" lines={5} measure="none">
        {text}
      </Text>
      <Text as="span" look="caption" tone="muted">
        {fullText.replace("{n}", text.length.toLocaleString("en-GB"))}
      </Text>
    </button>
  ) : (
    <div css={[cardSurface.base, styles.bubble]}>
      {isEmptyBody(line.body) ? (
        <Text as="p" look="bodySmall" tone="muted">
          {t({ en: "Wrote nothing.", zh: "没有写内容。" })}
        </Text>
      ) : (
        <LineBody line={line} />
      )}
    </div>
  );
  return (
    <div css={[styles.row, fresh && styles.fresh]}>
      <div css={styles.avatar} aria-hidden>
        {grouped ? null : (
          <svg viewBox="-1 -18 18 19" width="100%" height="100%">
            <AgentPortrait look={look} />
          </svg>
        )}
      </div>
      <div css={[stack.tight, styles.body]}>
        {grouped ? null : (
          <div css={flex.wrap}>
            <Text as="span" look="caption" tone="muted">
              {`${nameOf(line.agent)}${to === "" ? "" : ` → ${to}`} · ${time}${
                line.kind === "report" ? ` · ${kindName(line.kind)}` : ""
              }`}
            </Text>
          </div>
        )}
        {bubble}
      </div>
    </div>
  );
}
