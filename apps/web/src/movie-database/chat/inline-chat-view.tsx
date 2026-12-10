"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { px } from "@tuja/ui/motion/px";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { border, layer, rhythm, safeArea, space } from "@tuja/ui/tokens.stylex";
import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useListCallbackRef } from "react-window";
import { MediaDetailOverlay } from "#src/movie-database/details/media-detail-overlay.tsx";
import { MediaDetailProvider } from "#src/movie-database/details/media-detail-provider.tsx";
import { PersonDetailOverlay } from "#src/movie-database/details/person-detail-overlay.tsx";
import { gutterBleed } from "#src/movie-database/gutter-bleed.stylex.ts";
import { PreferenceManager } from "#src/movie-database/preferences/preference-panel.tsx";
import {
  screenScrollerOf,
  scrollEventTargetOf,
} from "#src/movie-database/screen-scroller-of.ts";
import { useAIChatContext } from "./ai-chat-provider.tsx";
import {
  ChatActionsContext,
  type AttachedMedia,
} from "./chat-actions-context.tsx";
import { ChatInputBar } from "./chat-input-bar.tsx";
import { ChatMessageList, extraRowsOf } from "./chat-message-list.tsx";
import { hasVisibleContent } from "./chat-message.tsx";
import { ConversationRestoreBanner } from "./conversation-restore-banner.tsx";
import { DATA_INLINE_CHAT_INPUT } from "./inline-chat-context.tsx";
import { ScrollToBottomButton } from "./scroll-to-bottom-button.tsx";

interface InlineChatViewProps {
  emptyState: ReactNode;
  messagesLabel: string;
  typingIndicatorLabel: string;
  scrollToBottomLabel: string;
  errorLabel: string;
  placeholder: string;
  sendLabel: string;
  stopLabel: string;
  removeAttachmentLabel: string;
}

export function InlineChatView({
  emptyState,
  messagesLabel,
  typingIndicatorLabel,
  scrollToBottomLabel,
  errorLabel,
  placeholder,
  sendLabel,
  stopLabel,
  removeAttachmentLabel,
}: InlineChatViewProps) {
  const {
    messages,
    status,
    error,
    sendMessage,
    stop,
    toolOutputs,
    previousConversationId,
    continueConversation,
    continueConversationStatus,
    dismissPreviousConversation,
  } = useAIChatContext();
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia | null>(
    null,
  );
  // Stop following new messages if the visitor scrolls up to read older ones,
  // and start following them again once they scroll back to the bottom
  const [isPinned, setIsPinned] = useState(true);

  const visibleMessages = messages.filter(hasVisibleContent);
  const extraRows = extraRowsOf({ messages, status, error });
  const rowCount = visibleMessages.length + extraRows.length;
  const lastMessage = messages.at(-1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [list, setList] = useListCallbackRef(null);
  const inputAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scroller = screenScrollerOf(containerRef.current);
    const target = scrollEventTargetOf(scroller);
    let prevScrollTop = scroller.scrollTop;
    const handleScroll = () => {
      const { clientHeight, scrollHeight, scrollTop } = scroller;

      // Scrolling to the bottom only ever moves down, so moving up means the visitor scrolled
      if (scrollTop < prevScrollTop) {
        setIsPinned(false);
      }
      if (scrollHeight - scrollTop - clientHeight <= 1) {
        setIsPinned(true);
      }

      prevScrollTop = scrollTop;
    };
    target.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // `scrollToRow` keeps a row within the scroll padding of the scroller, which
  // leaves room here for what stays below the last row.
  useEffect(() => {
    const inputArea = inputAreaRef.current;
    if (inputArea === null) return;
    const { style } = screenScrollerOf(inputArea);
    const observer = new ResizeObserver(() => {
      style.setProperty(
        "scroll-padding-bottom",
        `calc(${px(inputArea.offsetHeight)} + ${space._3})`,
      );
    });
    observer.observe(inputArea);
    return () => {
      observer.disconnect();
      style.removeProperty("scroll-padding-bottom");
    };
  }, []);

  const scrollToBottom = (behavior: ScrollBehavior) => {
    if (rowCount > 0) {
      list?.scrollToRow({ align: "end", behavior, index: rowCount - 1 });
    }
  };

  const followMessages = useEffectEvent(() => {
    if (isPinned) {
      scrollToBottom(status === "submitted" ? getScrollBehavior() : "instant");
    }
  });

  useEffect(() => {
    followMessages();
  }, [list, messages, rowCount]);

  const handleSend = (text: string) => {
    const message = attachedMedia
      ? `[About: ${attachedMedia.title} (${attachedMedia.mediaType}, id:${String(attachedMedia.id)})] ${text}`
      : text;
    setAttachedMedia(null);
    setIsPinned(true);
    void sendMessage({ text: message });
  };

  return (
    <MediaDetailProvider>
      <ChatActionsContext
        value={{
          sendMessage: handleSend,
          attachedMedia,
          setAttachedMedia,
        }}
      >
        <div ref={containerRef} css={[pageColumn.base, styles.container]}>
          {previousConversationId && messages.length === 0 && (
            <ConversationRestoreBanner
              onContinue={() => {
                setIsPinned(true);
                continueConversation();
              }}
              onDismiss={dismissPreviousConversation}
              isPending={continueConversationStatus === "pending"}
              hasError={continueConversationStatus === "error"}
            />
          )}
          <div css={[flex.col, styles.messages]}>
            {messages.length === 0 ? (
              <div css={styles.emptyStateWrapper}>{emptyState}</div>
            ) : (
              <ChatMessageList
                messages={visibleMessages}
                extraRows={extraRows}
                status={status}
                streamingMessageId={
                  status === "streaming" && lastMessage?.role === "assistant"
                    ? lastMessage.id
                    : undefined
                }
                lastAssistantMessageId={
                  messages.findLast((message) => message.role === "assistant")
                    ?.id
                }
                isPinned={isPinned}
                listRef={setList}
                onResize={() => {
                  // The answer grows faster than a smooth scroll arrives.
                  if (isPinned && status !== "submitted") {
                    scrollToBottom("instant");
                  }
                }}
                toolOutputs={toolOutputs}
                messagesLabel={messagesLabel}
                typingIndicatorLabel={typingIndicatorLabel}
                errorLabel={errorLabel}
              />
            )}
          </div>
          <div ref={inputAreaRef} css={[gutterBleed.base, styles.inputArea]}>
            <ScrollToBottomButton
              visible={!isPinned && messages.length > 0}
              label={scrollToBottomLabel}
              onClick={() => {
                scrollToBottom(getScrollBehavior());
              }}
            />
            <div css={styles.inputMeta}>
              <PreferenceManager />
            </div>
            <div {...{ [DATA_INLINE_CHAT_INPUT]: "" }}>
              <ChatInputBar
                placeholder={placeholder}
                sendLabel={sendLabel}
                stopLabel={stopLabel}
                removeAttachmentLabel={removeAttachmentLabel}
                status={status}
                attachedMedia={attachedMedia}
                onSend={handleSend}
                onStop={() => {
                  void stop();
                }}
                onClearAttachment={() => {
                  setAttachedMedia(null);
                }}
              />
            </div>
          </div>
        </div>
        <MediaDetailOverlay />
        <PersonDetailOverlay />
      </ChatActionsContext>
    </MediaDetailProvider>
  );
}

const styles = stylex.create({
  container: {
    display: "flex",
    flexDirection: "column",
    minHeight: `calc(100dvh - ${space._10} - ${safeArea.blockStart})`,
  },
  messages: {
    flexGrow: 1,
    paddingBlock: space._3,
  },
  emptyStateWrapper: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-start",
    flexGrow: 1,
    paddingTop: space._8,
  },
  inputMeta: {
    display: "flex",
    justifyContent: "flex-end",
    marginBottom: rhythm.tight,
  },
  inputArea: {
    position: "sticky",
    bottom: 0,
    flexShrink: 0,
    zIndex: layer.content,
    paddingTop: space._3,
    paddingBottom: `calc(${space._3} + env(safe-area-inset-bottom))`,
    borderTopWidth: border.size_1,
    borderTopStyle: "solid",
    borderTopColor: color.border,
    backgroundColor: color.background,
  },
});
