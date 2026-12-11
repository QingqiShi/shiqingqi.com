"use client";

import { ArrowDownIcon } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Sheet } from "@tuja/ui/components/sheet";
import { Spinner } from "@tuja/ui/components/spinner";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type UIEvent,
} from "react";
import { List, useDynamicRowHeight, useListCallbackRef } from "react-window";
import type { AgentContext } from "../runner-events/agent-context-of.ts";
import type { AgentLook } from "./agent-looks.ts";
import { rowKey, TranscriptRowView } from "./transcript-row-view.tsx";
import {
  countUntil,
  transcriptRows,
  type TranscriptRow,
} from "./transcript-rows.ts";
import { useKindName } from "./use-kind-name.ts";
import { useTranscript } from "./use-transcript.ts";

/** The average row height, as an estimate for rows that are not rendered yet. */
const DEFAULT_ROW_HEIGHT = 56;
/** Earlier rows load once the reader scrolls this close to the top. */
const EARLIER_PX = 400;

const styles = stylex.create({
  frame: {
    position: "relative",
    blockSize: "min(70dvh, 46rem)",
    marginInline: `calc(-1 * ${space._3})`,
  },
  list: { overflowAnchor: "none" },
  newer: {
    position: "absolute",
    insetBlockEnd: space._3,
    insetInline: 0,
    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  },
  newerButton: { pointerEvents: "auto" },
  state: { paddingBlock: space._6, display: "flex", justifyContent: "center" },
});

interface Opened {
  agent: string;
  name: string;
}

/**
 * The sheet of one agent's transcript in a session. It shows what the runner
 * process sent the agent (private messages, reports and speech from
 * colleagues, each with its sender, and the runner process's own lines),
 * what the agent wrote, thought and called, with the result of each call,
 * and what the agent process added by itself. The sheet follows the newest
 * row unless the reader scrolled up, and loads earlier rows when the reader
 * scrolls to the top. While the session runs it fetches new entries every
 * few seconds. In a replay it shows the rows up to the playhead (`until`).
 * Above the rows it says how full the agent's context window is.
 */
export function TranscriptSheet({
  teamSessionId,
  opened,
  looks,
  nameOf,
  until,
  context,
  liftFrom,
  onClose,
}: {
  teamSessionId: string;
  /** The agent whose transcript is open; null when none is. */
  opened: Opened | null;
  looks: ReadonlyMap<string, AgentLook>;
  nameOf: (agentId: string) => string;
  /** The instant of the playhead in a replay; null to show every row. */
  until: number | null;
  /** How full the agent's context window is; undefined before its first response. */
  context?: AgentContext;
  liftFrom: () => HTMLElement | null;
  onClose: () => void;
}) {
  const locale = useLocale();
  const transcript = useTranscript(teamSessionId, opened?.agent ?? null, until);
  const count = countUntil(transcript.entries, until);
  const rows = transcriptRows(
    transcript.entries.slice(0, count),
    transcript.ids,
  );
  const title = opened?.name ?? "";
  const tokens = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const contextText =
    context === undefined
      ? null
      : (context.compactions === 0
          ? t({
              en: "Context {tokens} of {window}, compacts at {compactAt}",
              zh: "上下文 {tokens} / {window}，到 {compactAt} 时压缩",
            })
          : t({
              en: "Context {tokens} of {window}, compacts at {compactAt}, compacted {count}×",
              zh: "上下文 {tokens} / {window}，到 {compactAt} 时压缩，已压缩 {count} 次",
            })
        )
          .replace("{tokens}", tokens.format(context.tokens))
          .replace("{window}", tokens.format(context.window))
          .replace("{compactAt}", tokens.format(context.compactAt))
          .replace("{count}", String(context.compactions));
  return (
    <Sheet
      isOpen={opened !== null}
      onClose={onClose}
      closeLabel={t({ en: "Close", zh: "关闭" })}
      title={t({ en: "{name}'s transcript", zh: "{name}的完整记录" }).replace(
        "{name}",
        title,
      )}
      liftFrom={liftFrom}
    >
      <div css={stack.item}>
        {opened === null || contextText === null ? null : (
          <Text as="p" look="caption" tone="muted" numeric>
            {contextText}
          </Text>
        )}
        {opened === null ? null : transcript.status === "loading" ? (
          <div css={styles.state}>
            <Spinner label={t({ en: "Loading", zh: "加载中" })} />
          </div>
        ) : transcript.status === "unavailable" ? (
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "This server keeps no transcripts.",
              zh: "这个服务器不保存完整记录。",
            })}
          </Text>
        ) : rows.length === 0 ? (
          <Text as="p" look="bodySmall" tone="muted">
            {transcript.entries.length > 0
              ? t({
                  en: "Nothing yet at this point of the replay.",
                  zh: "回放到这里还没有内容。",
                })
              : t({
                  en: "No transcript of this session yet.",
                  zh: "这次工作还没有完整记录。",
                })}
          </Text>
        ) : (
          <TranscriptList
            key={opened.agent}
            rows={rows}
            agent={opened.agent}
            looks={looks}
            nameOf={nameOf}
            earlier={transcript.earlier}
            onEarlier={transcript.loadEarlier}
          />
        )}
      </div>
    </Sheet>
  );
}

function TranscriptList({
  rows,
  agent,
  looks,
  nameOf,
  earlier,
  onEarlier,
}: {
  rows: readonly TranscriptRow[];
  agent: string;
  looks: ReadonlyMap<string, AgentLook>;
  nameOf: (agentId: string) => string;
  /** True when earlier rows can be loaded with `onEarlier`. */
  earlier: boolean;
  onEarlier: () => void;
}) {
  const [list, setList] = useListCallbackRef(null);
  const rowHeight = useDynamicRowHeight({
    defaultRowHeight: DEFAULT_ROW_HEIGHT,
  });
  const isPinnedRef = useRef(true);
  const prevScrollTopRef = useRef(0);
  const scrolledCountRef = useRef(0);
  /** The id of the first row in view, and of the first row loaded, to keep the reader's place when earlier rows arrive. */
  const topRowRef = useRef<string | undefined>(undefined);
  const firstRowRef = useRef(rows.at(0)?.id);
  const [seenId, setSeenId] = useState(rows.at(-1)?.id);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const locale = useLocale();
  const kindName = useKindName();
  const count = rows.length;
  const newest = t({ en: "{n} new", zh: "{n} 条新内容" });

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
    if (scrollTop < prevScrollTopRef.current) isPinnedRef.current = false;
    if (scrollHeight - scrollTop - clientHeight <= 1) {
      isPinnedRef.current = true;
    }
    prevScrollTopRef.current = scrollTop;
    if (isPinnedRef.current) setSeenId(rows.at(-1)?.id);
    if (earlier && scrollTop < EARLIER_PX) onEarlier();
  };

  useLayoutEffect(() => {
    const first = rows.at(0)?.id;
    if (first === firstRowRef.current) return;
    firstRowRef.current = first;
    const index = rows.findIndex((row) => row.id === topRowRef.current);
    if (!isPinnedRef.current && index > 0) {
      list?.scrollToRow({ align: "start", behavior: "instant", index });
    }
  }, [list, rows]);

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
    const element = list?.element;
    if (earlier && element && element.scrollHeight <= element.clientHeight) {
      onEarlier();
    }
  }, [list, rows, earlier, onEarlier]);

  const seenIndex = rows.findIndex((row) => row.id === seenId);
  useEffect(() => {
    if (isPinnedRef.current || seenIndex === -1) setSeenId(rows.at(-1)?.id);
  }, [rows, seenIndex]);

  const toggle = (id: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const unseen = seenIndex === -1 ? 0 : count - 1 - seenIndex;

  return (
    <div css={styles.frame}>
      <List
        {...stylex.props(styles.list)}
        listRef={setList}
        onScroll={onScroll}
        onRowsRendered={({ startIndex }) => {
          topRowRef.current = rows[startIndex]?.id;
        }}
        rowComponent={TranscriptRowView}
        rowCount={count}
        rowHeight={rowHeight}
        rowKey={rowKey}
        rowProps={{
          rows,
          agent,
          looks,
          nameOf,
          kindName,
          locale,
          open,
          toggle,
        }}
        tabIndex={0}
        aria-label={t({ en: "Transcript", zh: "完整记录" })}
      />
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
    </div>
  );
}
