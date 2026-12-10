"use client";

import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ClockCounterClockwise";
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr/Sparkle";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import { useHeroVisibility } from "#src/movie-database/browse/hero-visibility-context.ts";
import { PreferenceManager } from "#src/movie-database/preferences/preference-panel.tsx";
import { useAIChatContext } from "./ai-chat-provider.tsx";
import { ChatTextarea } from "./chat-textarea.tsx";
import { DATA_INLINE_CHAT_INPUT, useInlineChat } from "./inline-chat-context";
import { SuggestionChips } from "./suggestion-chips";
import { useAIChatSend } from "./use-ai-chat-send.ts";

interface HeroChatInputProps {
  placeholder: string;
  sendLabel: string;
  suggestions: ReadonlyArray<string>;
  suggestionsGroupLabel: string;
}

export function HeroChatInput({
  placeholder,
  sendLabel,
  suggestions,
  suggestionsGroupLabel,
}: HeroChatInputProps) {
  const { send, isLoading } = useAIChatSend();
  const { heroInputRef, heroSlotRef, isHeroInputVisible } = useHeroVisibility();
  const { previousConversationId, continueConversationStatus } =
    useAIChatContext();
  const { openChatWithConversation } = useInlineChat();

  const hasPreviousConversation = previousConversationId != null;
  const continueLabel =
    continueConversationStatus === "error"
      ? t({
          en: "Couldn't restore — try again",
          zh: "无法恢复，请重试",
        })
      : continueConversationStatus === "pending"
        ? t({ en: "Resuming previous chat…", zh: "恢复中…" })
        : t({
            en: "Continue previous conversation",
            zh: "继续上次的对话",
          });

  return (
    <>
      <div ref={heroSlotRef}>
        <div
          ref={heroInputRef}
          css={isHeroInputVisible ? styles.visible : styles.hidden}
          aria-hidden={!isHeroInputVisible || undefined}
          inert={!isHeroInputVisible || undefined}
        >
          <div {...{ [DATA_INLINE_CHAT_INPUT]: "" }}>
            <ChatTextarea
              placeholder={placeholder}
              sendLabel={sendLabel}
              onSubmit={send}
              submitDisabled={isLoading}
              // The hero is a full composer, not a toolbar field: a long
              // prompt grows the box instead of scrolling out of view, and
              // Shift+Enter still breaks a line.
              multiline
              leading={<SparkleIcon weight="fill" />}
            />
          </div>
        </div>
      </div>
      <div css={[flex.between, styles.meta]}>
        {hasPreviousConversation ? (
          <Button
            look="ghost"
            size="xs"
            bleed="start"
            onClick={openChatWithConversation}
            disabled={continueConversationStatus === "pending"}
            aria-busy={
              continueConversationStatus === "pending" ? true : undefined
            }
            icon={
              <ClockCounterClockwiseIcon weight="bold" role="presentation" />
            }
          >
            {continueLabel}
          </Button>
        ) : (
          <span aria-hidden="true" />
        )}
        <PreferenceManager />
      </div>
      <div css={styles.suggestions}>
        <SuggestionChips
          suggestions={suggestions}
          groupLabel={suggestionsGroupLabel}
          onSelect={send}
          disabled={isLoading}
        />
      </div>
    </>
  );
}

const styles = stylex.create({
  visible: {
    opacity: 1,
    pointerEvents: "auto",
  },
  hidden: {
    opacity: 0,
    pointerEvents: "none",
  },
  meta: {
    alignItems: "center",
    gap: rhythm.item,
    marginTop: rhythm.tight,
  },
  suggestions: {
    marginTop: rhythm.item,
  },
});
