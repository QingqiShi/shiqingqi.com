"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, constants, shadow, space } from "@tuja/ui/tokens.stylex";
import {
  getToolName,
  isReasoningUIPart,
  isTextUIPart,
  isToolUIPart,
  type TextUIPart,
  type UIMessage,
} from "ai";
import { useState } from "react";
import type { ToolOutputMaps } from "#src/movie-database/chat/tool-output/accumulate-tool-outputs.ts";
import { ToolActivityGroup } from "#src/movie-database/chat/tool-output/tool-activity-group.tsx";
import { ToolVisualOutput } from "#src/movie-database/chat/tool-output/tool-visual-output.tsx";
import { CompactionNotice } from "./compaction-notice";
import { SmoothedMarkdownContent } from "./smoothed-markdown-content";
import { toDisplayParts } from "./to-display-parts";

interface ChatMessageProps {
  message: UIMessage;
  isStreaming?: boolean;
  isLastAssistantMessage?: boolean;
  toolOutputs: ToolOutputMaps;
}

export function ChatMessage({
  message,
  isStreaming = false,
  isLastAssistantMessage = false,
  toolOutputs,
}: ChatMessageProps) {
  const isUser = message.role === "user";
  const [releasedTextParts, setReleasedTextParts] = useState(1);
  const parts = displayPartsOf(message);

  const {
    toolParts,
    hasVisibleContent,
    firstToolIndex,
    partKeys,
    textPartCount,
    textPartIndexes,
    textPartTrailingBuffers,
  } = deriveMessageData(parts, message.role);

  if (!hasVisibleContent) return null;

  return (
    <div
      css={[
        styles.bubble,
        corner.radius_3,
        typeModifier.verbatim,
        isUser ? styles.userBubble : styles.assistantBubble,
      ]}
    >
      {parts.map((part, index) => {
        const key = partKeys[index];
        if (isTextUIPart(part)) {
          const currentTextIndex = textPartIndexes[index];
          if (isUser) {
            const visibleText = stripUserScaffolding(part.text);
            // The prefs context (`[User Preferences]…`) is sometimes
            // pushed as a whole part on its own, so it can vanish entirely
            // after stripping — don't render an empty bubble line.
            if (visibleText.length === 0) return null;
            return (
              <p key={key} css={[typeRole.body, styles.partBase, styles.text]}>
                {visibleText}
              </p>
            );
          }

          // During streaming, queue text parts so each waits for the
          // previous one's animation to finish before appearing.
          if (isStreaming && currentTextIndex >= releasedTextParts) return null;

          if (isCompactionPart(part)) {
            return (
              <div key={key} css={[typeRole.body, styles.partBase]}>
                <CompactionNotice />
              </div>
            );
          }

          const isActiveTextPart =
            isStreaming && currentTextIndex === releasedTextParts - 1;
          // Won't receive more content — safe to fire onCaughtUp
          const isComplete =
            !isStreaming || currentTextIndex < textPartCount - 1;
          return (
            <div key={key} css={[typeRole.body, styles.partBase]}>
              <SmoothedMarkdownContent
                content={part.text}
                onCaughtUp={
                  isActiveTextPart
                    ? () => {
                        setReleasedTextParts((prev) => prev + 1);
                      }
                    : undefined
                }
                complete={isComplete}
                startRevealed={!isStreaming}
                trailingBufferHint={
                  isStreaming
                    ? textPartTrailingBuffers[currentTextIndex]
                    : undefined
                }
              />
            </div>
          );
        }

        if (isReasoningUIPart(part)) {
          if (part.text.length === 0) return null;
          return (
            <Text
              key={key}
              look="bodySmall"
              tone="muted"
              measure="none"
              css={styles.reasoning}
            >
              {part.text}
            </Text>
          );
        }

        if (isToolUIPart(part)) {
          const toolName = getToolName(part);
          const isFirstTool = index === firstToolIndex;
          const hasVisualOutput =
            toolName === "present_media" ||
            toolName === "present_watch_providers" ||
            toolName === "present_provider_regions" ||
            toolName === "present_person" ||
            toolName === "review_summary";

          if (!isFirstTool && !hasVisualOutput) return null;

          const toolInput = "input" in part ? part.input : undefined;
          const toolOutput = "output" in part ? part.output : undefined;
          return (
            <div key={key}>
              {isFirstTool && (
                <ToolActivityGroup
                  toolParts={toolParts}
                  isStreaming={isStreaming}
                />
              )}
              {hasVisualOutput && (
                <ToolVisualOutput
                  toolName={toolName}
                  state={part.state}
                  input={toolInput}
                  output={toolOutput}
                  searchResultsMap={toolOutputs.searchResultsMap}
                  personResultsMap={toolOutputs.personResultsMap}
                  watchProvidersMap={toolOutputs.watchProvidersMap}
                  isLastAssistantMessage={isLastAssistantMessage}
                />
              )}
            </div>
          );
        }

        // step-start, source-url, source-document, file, data — intentionally invisible
        return null;
      })}
    </div>
  );
}

/** Whether the message shows anything. `ChatMessage` renders nothing for one that does not. */
export function hasVisibleContent(message: UIMessage): boolean {
  return deriveMessageData(displayPartsOf(message), message.role)
    .hasVisibleContent;
}

function displayPartsOf(message: UIMessage) {
  return message.role === "user"
    ? message.parts
    : toDisplayParts(message.parts);
}

const ATTACHED_MEDIA_PREFIX = /^\[About: .+ \((?:movie|tv)(?:, id:\d+)?\)] /;
// The transport prepends `[User Preferences]\nLikes: …\nDislikes: …` to the
// first user message of a fresh conversation so the assistant can personalise
// its first reply. The block is internal scaffolding; users never typed it.
// The trailing `\n?` covers the (currently unused) shape where the prefs
// would sit inline with the user's text in a single part.
const USER_PREFERENCES_PREFIX =
  /^\[User Preferences\](?:\n(?:Likes|Dislikes): [^\n]*)+\n?/;

function stripUserScaffolding(text: string): string {
  return text
    .replace(USER_PREFERENCES_PREFIX, "")
    .replace(ATTACHED_MEDIA_PREFIX, "");
}

function isCompactionPart(part: TextUIPart): boolean {
  return part.providerMetadata?.anthropic.type === "compaction";
}

function deriveMessageData(
  parts: UIMessage["parts"],
  role?: UIMessage["role"],
) {
  const toolParts: Array<{
    toolCallId: string;
    toolName: string;
    state: string;
    input: unknown;
    output: unknown;
  }> = [];
  let hasVisibleContent = false;
  let firstToolIndex = -1;
  let textPartCount = 0;
  const textPartIndexes: number[] = [];
  const textPartLengths: number[] = [];
  const partKeys: string[] = [];
  const typeCounts = new Map<string, number>();

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];

    // Generate a stable key for each part
    if (isToolUIPart(part)) {
      partKeys.push(`tool-${part.toolCallId}`);
    } else {
      const typeKey = part.type;
      const count = typeCounts.get(typeKey) ?? 0;
      typeCounts.set(typeKey, count + 1);
      partKeys.push(`${typeKey}-${String(count)}`);
    }

    if (isToolUIPart(part)) {
      const name = getToolName(part);
      if (firstToolIndex === -1) firstToolIndex = i;
      toolParts.push({
        toolCallId: part.toolCallId,
        toolName: name,
        state: part.state,
        input: "input" in part ? part.input : undefined,
        output: "output" in part ? part.output : undefined,
      });
      hasVisibleContent = true;
    } else {
      if (isTextUIPart(part)) {
        textPartIndexes[i] = textPartCount;
        textPartCount++;
        textPartLengths.push(part.text.length);
        if (!hasVisibleContent) {
          // For user messages, a part that is purely transport scaffolding
          // contributes nothing visible after stripping — don't let it keep
          // an otherwise-empty bubble alive.
          const visibleLength =
            role === "user"
              ? stripUserScaffolding(part.text).length
              : part.text.length;
          if (visibleLength > 0) hasVisibleContent = true;
        }
      } else if (
        !hasVisibleContent &&
        isReasoningUIPart(part) &&
        part.text.length > 0
      ) {
        hasVisibleContent = true;
      }
    }
  }

  const textPartTrailingBuffers: number[] = [];
  let trailingSum = 0;
  for (let i = textPartLengths.length - 1; i >= 0; i--) {
    textPartTrailingBuffers[i] = trailingSum;
    trailingSum += textPartLengths[i];
  }

  return {
    toolParts,
    hasVisibleContent,
    firstToolIndex,
    partKeys,
    textPartCount,
    textPartIndexes,
    textPartTrailingBuffers,
  };
}

const styles = stylex.create({
  bubble: {
    maxWidth: "100%",
    paddingBlock: space._2,
    paddingInline: space._3,
  },
  userBubble: {
    marginLeft: "auto",
    backgroundColor: color.primary,
    color: color.primaryForeground,
    borderBottomRightRadius: border.radius_1,
    cornerBottomRightShape: "squircle",
  },
  assistantBubble: {
    marginRight: "auto",
    color: color.foreground,
    backgroundColor: {
      default: color.card,
      [constants.DARK]: `color-mix(in srgb, ${color.card} 60%, transparent)`,
    },
    backdropFilter: "blur(12px)",
    boxShadow: {
      default: shadow._1,
      [constants.DARK]: "none",
    },
    borderBottomLeftRadius: border.radius_1,
    cornerBottomLeftShape: "squircle",
  },
  partBase: {
    margin: 0,
    wordBreak: "break-word",
  },
  text: {
    whiteSpace: "pre-wrap",
  },
  reasoning: {
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
    fontStyle: "italic",
  },
});
