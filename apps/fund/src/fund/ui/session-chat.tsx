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
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EMPTY_BODY } from "../record/empty-body.ts";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import { MarkdownText } from "./markdown-text.tsx";
import type { MemberLook } from "./member-looks.ts";
import { MemberSprite } from "./member-sprite.tsx";
import { plainText } from "./plain-text.ts";
import { displayTime } from "./session-label.ts";
import { useKindName } from "./use-kind-name.ts";
import { useSeatLabel } from "./use-seat-label.ts";
import { useSeatName } from "./use-seat-name.ts";

/** The most characters of a message that its bubble shows whole. */
const WHOLE = 220;
const NEAR_END = 48;
const BUBBLES = new Set(["said", "message", "report", "statement", "reply"]);
const BESIDE = "@container (width >= 44rem)";
const NO_TEXT = new Set<string>(Object.values(EMPTY_BODY));

const pop = stylex.keyframes({
  "0%": { opacity: 0, transform: "translateY(0.75rem) scale(0.96)" },
  "100%": { opacity: 1, transform: "none" },
});
const styles = stylex.create({
  panel: {
    position: "relative",
    minInlineSize: 0,
    overflow: "hidden",
    blockSize: {
      default: "clamp(11rem, calc(100dvh - 30rem), 44rem)",
      [BESIDE]: "auto",
    },
  },
  scroller: {
    position: "absolute",
    inset: 0,
    overflowY: "auto",
    overflowAnchor: "none",
    padding: space._3,
  },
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
  line: RecordLine;
  /** The instant at which it happened. */
  happenedAt: number;
}

/**
 * What was said in a session as a chat, oldest first: a bubble for what a
 * member said to others, a quiet line for the rest. The newest is at the end,
 * and the chat follows it unless the reader has scrolled up, when a button
 * counts what came since. A long message shows its start and opens whole.
 */
export function SessionChat({
  entries,
  looks,
  seats,
  fresh,
  onOpenChange,
}: {
  entries: readonly ChatItem[];
  looks: ReadonlyMap<string, MemberLook>;
  /** Every seat of the fund, for how each one is named. */
  seats: readonly RoomSeat[];
  /** The id of the entry that happens now, which comes in with a motion. */
  fresh: string | null;
  /** Whether a message is open whole. */
  onOpenChange?: (open: boolean) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const [seen, setSeen] = useState(entries.length);
  const [opened, setOpened] = useState<ChatItem | null>(null);
  const liftedRef = useRef<HTMLElement | null>(null);
  const kindName = useKindName();
  const seatName = useSeatName({});
  const seatLabel = useSeatLabel();
  const nameOf = (id: string) => {
    const seat = seats.find((candidate) => candidate.id === id);
    return seat === undefined ? seatName(id) : seatLabel(seat);
  };
  const locale = useLocale();
  const count = entries.length;
  const newest = t({ en: "{n} new", zh: "{n} 条新消息" });

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller === null || !followRef.current) return;
    scroller.scrollTop = scroller.scrollHeight;
  }, [count]);
  useEffect(() => {
    if (followRef.current || count < seen) setSeen(count);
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
        ref={scrollerRef}
        css={styles.scroller}
        tabIndex={0}
        role="log"
        aria-label={t({ en: "What was said", zh: "发言记录" })}
        onScroll={({ currentTarget }) => {
          const end =
            currentTarget.scrollHeight -
            currentTarget.scrollTop -
            currentTarget.clientHeight;
          followRef.current = end < NEAR_END;
          if (followRef.current) setSeen(count);
        }}
      >
        <div css={stack.item}>
          {entries.map((entry, index) => (
            <ChatEntry
              key={entry.line.id}
              entry={entry}
              before={index === 0 ? null : entries[index - 1]}
              look={looks.get(entry.line.seat)}
              nameOf={nameOf}
              kindName={kindName}
              time={displayTime(new Date(entry.happenedAt), locale)}
              fresh={entry.line.id === fresh}
              onOpen={open}
            />
          ))}
        </div>
      </div>
      {unseen > 0 ? (
        <div css={styles.newer}>
          <Button
            size="sm"
            look="primary"
            icon={<ArrowDownIcon weight="bold" />}
            css={styles.newerButton}
            onClick={() => {
              const scroller = scrollerRef.current;
              if (scroller === null) return;
              scroller.scrollTop = scroller.scrollHeight;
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
        title={opened === null ? "" : nameOf(opened.line.seat)}
        liftFrom={() => liftedRef.current}
      >
        {opened === null ? null : (
          <div css={stack.item}>
            <Text as="p" look="bodySmall" tone="muted">
              {`${displayTime(new Date(opened.happenedAt), locale)} · ${kindName(opened.line.kind)}`}
            </Text>
            <MarkdownText>{opened.line.body}</MarkdownText>
          </div>
        )}
      </Sheet>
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
  look: MemberLook | undefined;
  nameOf: (id: string) => string;
  kindName: (kind: string) => string;
  time: string;
  fresh: boolean;
  onOpen: (entry: ChatItem, from: HTMLElement) => void;
}) {
  const { line } = entry;
  const everyone = t({ en: "everyone", zh: "全体成员" });
  const separator = t({ en: ", ", zh: "、" });
  const colon = t({ en: ": ", zh: "：" });
  const fullText = t({ en: "Read all {n} characters", zh: "全文 {n} 字" });
  const text = plainText(line.body);
  const isBubble = BUBBLES.has(line.kind) && look !== undefined;
  const to = line.toEveryone
    ? everyone
    : line.toSeats.map(nameOf).join(separator);

  if (!isBubble) {
    const who = nameOf(line.seat);
    const readable = !NO_TEXT.has(line.body);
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
    before.line.seat === line.seat &&
    before.line.kind === line.kind &&
    before.line.toSeats.join() === line.toSeats.join();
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
      {NO_TEXT.has(line.body) ? (
        <Text as="p" look="bodySmall" tone="muted">
          {t({ en: "Wrote nothing.", zh: "没有写内容。" })}
        </Text>
      ) : (
        <MarkdownText>{line.body}</MarkdownText>
      )}
    </div>
  );
  return (
    <div css={[styles.row, fresh && styles.fresh]}>
      <div css={styles.avatar} aria-hidden>
        {grouped ? null : (
          <svg viewBox="-1 -18 18 19" width="100%" height="100%">
            <MemberSprite
              look={look}
              pose="neutral"
              phase={0}
              hop={null}
              hopKey=""
            />
          </svg>
        )}
      </div>
      <div css={[stack.tight, styles.body]}>
        {grouped ? null : (
          <div css={flex.wrap}>
            <Text as="span" look="caption" tone="muted">
              {`${nameOf(line.seat)}${to === "" ? "" : ` → ${to}`} · ${time}${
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
