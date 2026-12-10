"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Callout } from "@tuja/ui/components/callout";
import { useSplitViewColumn } from "@tuja/ui/components/navigation-split-view";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { ChatStatus, UIMessage } from "ai";
import type { Ref } from "react";
import {
  List,
  useDynamicRowHeight,
  type ListImperativeAPI,
  type RowComponentProps,
} from "react-window";
import type { ToolOutputMaps } from "#src/movie-database/chat/tool-output/accumulate-tool-outputs.ts";
import { ChatMessage } from "./chat-message";
import {
  COMPACTION_TRIGGER_TOKENS,
  USAGE_WARNING_RATIO,
} from "./context-management-config.ts";
import { TypingIndicator } from "./typing-indicator";
import type { ChatMessageMetadata } from "./use-ai-chat.ts";

const DEFAULT_ROW_HEIGHT = 50;
const USAGE_WARNING_THRESHOLD = COMPACTION_TRIGGER_TOKENS * USAGE_WARNING_RATIO;

type ChatMessages = ReadonlyArray<UIMessage<ChatMessageMetadata>>;

/** A row below the messages. */
type ExtraRow = "typing" | "error" | "usage-warning";

export function extraRowsOf({
  messages,
  status,
  error,
}: {
  messages: ChatMessages;
  status: ChatStatus;
  error: Error | undefined;
}): ExtraRow[] {
  const rows: ExtraRow[] = [];
  if (status === "submitted" || status === "streaming") rows.push("typing");
  if (status === "error" && error != null) rows.push("error");
  if (getLatestInputTokens(messages) >= USAGE_WARNING_THRESHOLD) {
    rows.push("usage-warning");
  }
  return rows;
}

function getLatestInputTokens(messages: ChatMessages): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role === "assistant" && msg.metadata?.inputTokens != null) {
      return msg.metadata.inputTokens;
    }
  }
  return 0;
}

interface RowProps {
  messages: ChatMessages;
  extraRows: readonly ExtraRow[];
  streamingMessageId: string | undefined;
  lastAssistantMessageId: string | undefined;
  toolOutputs: ToolOutputMaps;
  typingIndicatorLabel: string;
  isTypingIndicatorExiting: boolean;
  errorLabel: string;
}

function rowKey(index: number, { messages, extraRows }: RowProps) {
  return index < messages.length
    ? messages[index].id
    : extraRows[index - messages.length];
}

function Row({
  ariaAttributes,
  index,
  style,
  messages,
  extraRows,
  streamingMessageId,
  lastAssistantMessageId,
  toolOutputs,
  typingIndicatorLabel,
  isTypingIndicatorExiting,
  errorLabel,
}: RowComponentProps<RowProps>) {
  return (
    <div {...ariaAttributes} style={style}>
      <div css={[flex.col, index > 0 && styles.spaced]}>
        {index < messages.length ? (
          <ChatMessage
            message={messages[index]}
            isStreaming={messages[index].id === streamingMessageId}
            isLastAssistantMessage={
              messages[index].id === lastAssistantMessageId
            }
            toolOutputs={toolOutputs}
          />
        ) : (
          <ExtraRowContent
            row={extraRows[index - messages.length]}
            typingIndicatorLabel={typingIndicatorLabel}
            isTypingIndicatorExiting={isTypingIndicatorExiting}
            errorLabel={errorLabel}
          />
        )}
      </div>
    </div>
  );
}

interface ExtraRowContentProps {
  row: ExtraRow;
  typingIndicatorLabel: string;
  isTypingIndicatorExiting: boolean;
  errorLabel: string;
}

function ExtraRowContent({
  row,
  typingIndicatorLabel,
  isTypingIndicatorExiting,
  errorLabel,
}: ExtraRowContentProps) {
  switch (row) {
    case "typing":
      return (
        <TypingIndicator
          label={typingIndicatorLabel}
          isExiting={isTypingIndicatorExiting}
        />
      );
    case "error":
      return (
        <Callout intent="destructive" role="alert">
          {errorLabel}
        </Callout>
      );
    case "usage-warning":
      return (
        <Callout intent="warning" role="status">
          {t({
            en: "The conversation is getting lengthy",
            zh: "对话越来越长",
          })}
        </Callout>
      );
  }
}

interface ChatMessageListProps {
  /** The messages that have something to show. */
  messages: ChatMessages;
  extraRows: readonly ExtraRow[];
  status: ChatStatus;
  streamingMessageId: string | undefined;
  lastAssistantMessageId: string | undefined;
  isPinned: boolean;
  listRef: Ref<ListImperativeAPI>;
  onResize: () => void;
  toolOutputs: ToolOutputMaps;
  messagesLabel: string;
  typingIndicatorLabel: string;
  errorLabel: string;
}

export function ChatMessageList({
  messages,
  extraRows,
  status,
  streamingMessageId,
  lastAssistantMessageId,
  isPinned,
  listRef,
  onResize,
  toolOutputs,
  messagesLabel,
  typingIndicatorLabel,
  errorLabel,
}: ChatMessageListProps) {
  // The chat scrolls with the split view's column, or with the page on a phone.
  const scroller = useSplitViewColumn()?.scroller;
  const rowHeight = useDynamicRowHeight({
    defaultRowHeight: DEFAULT_ROW_HEIGHT,
  });

  // A row that mounts while the user scrolls up is not announced.
  const isLive = status !== "streaming" && isPinned;

  return (
    <div
      role="log"
      aria-live={isLive ? "polite" : "off"}
      aria-label={messagesLabel}
    >
      <List
        listRef={listRef}
        onResize={onResize}
        rowComponent={Row}
        rowCount={messages.length + extraRows.length}
        rowHeight={rowHeight}
        rowKey={rowKey}
        rowProps={{
          messages,
          extraRows,
          streamingMessageId,
          lastAssistantMessageId,
          toolOutputs,
          typingIndicatorLabel,
          isTypingIndicatorExiting: status !== "submitted",
          errorLabel,
        }}
        scrollElement={scroller === undefined ? "window" : scroller}
      />
    </div>
  );
}

const styles = stylex.create({
  spaced: {
    paddingBlockStart: rhythm.item,
  },
});
