import { type UseChatHelpers, useChat } from "@ai-sdk/react";
import { captureException } from "@tuja/analytics/capture-exception";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import { useEffect, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { accumulateToolOutputs } from "#src/movie-database/chat/tool-output/accumulate-tool-outputs.ts";
import { toolOutputsFingerprint } from "#src/movie-database/chat/tool-output/tool-outputs-fingerprint.ts";
import { savePreferenceInputSchema } from "#src/movie-database/chat/tools/save-preference-tool.ts";
import { getPreferencesContextReady } from "#src/movie-database/preferences/get-preferences-context-ready.ts";
import { mergePreferences } from "#src/movie-database/preferences/merge-preferences.ts";
import { preferenceCache } from "#src/movie-database/preferences/preference-cache.ts";
import { captureMessageSend } from "./capture-message-send.ts";
import { chatMessageMetadataSchema } from "./chat-message-metadata-schema.ts";
import { findLatestMoodFromMessages } from "./find-latest-mood-from-messages.ts";
import { isUIMessage } from "./is-ui-message.ts";
import type { ChatMessageMetadata, ChatMood } from "./types.ts";

export type { ChatMood, ChatMessageMetadata };

type ChatUIMessage = UIMessage<ChatMessageMetadata>;

function findConversationIdFromMessages(
  messages: ChatUIMessage[],
): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const metadata = messages[i].metadata;
    const conversationId = metadata?.conversationId ?? metadata?.sessionId;
    if (conversationId) {
      return conversationId;
    }
  }
  return undefined;
}

const STORAGE_KEY_PREFIX = "ai-chat-conversation:";
const LEGACY_STORAGE_KEY_PREFIX = "ai-chat-session:";

function getStoredConversationId(locale: SupportedLocale): string | null {
  try {
    return (
      localStorage.getItem(`${STORAGE_KEY_PREFIX}${locale}`) ??
      localStorage.getItem(`${LEGACY_STORAGE_KEY_PREFIX}${locale}`)
    );
  } catch {
    return null;
  }
}

function setStoredConversationId(
  locale: SupportedLocale,
  conversationId: string,
) {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${locale}`, conversationId);
    localStorage.removeItem(`${LEGACY_STORAGE_KEY_PREFIX}${locale}`);
  } catch {
    // May throw in SSR or when storage quota is exceeded
  }
}

function clearStoredConversationId(locale: SupportedLocale) {
  try {
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}${locale}`);
    localStorage.removeItem(`${LEGACY_STORAGE_KEY_PREFIX}${locale}`);
  } catch {
    // Intentionally ignored — localStorage may be unavailable
  }
}

const conversationResponseSchema = z.object({
  messages: z.array(z.custom<ChatUIMessage>(isUIMessage)),
  conversationId: z.string(),
});

async function fetchConversation(
  conversationId: string,
): Promise<{ messages: ChatUIMessage[]; conversationId: string } | null> {
  const response = await fetch("/api/ai-chat/conversation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId }),
  });
  if (response.ok) {
    return conversationResponseSchema.parse(await response.json());
  }
  if (response.status === 404) {
    return null;
  }
  throw new Error(`Failed to fetch conversation: ${String(response.status)}`);
}

// localStorage doesn't fire storage events for same-tab changes and we only
// need the value at mount time, so subscribe is a no-op. Module-level constant
// ensures referential stability for useSyncExternalStore.
const noopSubscribe = () => () => {};

export function useAIChat({ locale }: { locale: SupportedLocale }) {
  // Read the stored conversation ID from localStorage via useSyncExternalStore.
  // This avoids the hydration mismatch (getServerSnapshot returns null for SSR)
  // without needing a useEffect + setState workaround.
  const storedConversationId = useSyncExternalStore(
    noopSubscribe,
    () => getStoredConversationId(locale),
    () => null,
  );

  // Track whether the banner has been dismissed (user started chatting,
  // continued, or explicitly dismissed). Resets when locale changes so a
  // stored conversation for the new locale can surface.
  const [dismissed, setDismissed] = useState(false);
  const [dismissedForLocale, setDismissedForLocale] = useState(locale);
  if (dismissedForLocale !== locale) {
    setDismissedForLocale(locale);
    setDismissed(false);
  }

  const [continueConversationStatus, setContinueConversationStatus] = useState<
    "idle" | "pending" | "error"
  >("idle");

  const chatResult = useChat<ChatUIMessage>({
    transport: new DefaultChatTransport<ChatUIMessage>({
      api: "/api/ai-chat",
      prepareSendMessagesRequest: ({ messages, trigger }) => {
        const conversationId = findConversationIdFromMessages(messages);
        if (trigger === "regenerate-message") {
          return { body: { conversationId, locale, trigger } };
        }
        const lastMessage = messages[messages.length - 1];

        if (!conversationId && messages.length > 0) {
          const prefsCtx = preferenceCache.context;
          if (prefsCtx) {
            const enrichedMessage = {
              ...lastMessage,
              parts: [
                { type: "text" as const, text: prefsCtx },
                ...lastMessage.parts,
              ],
            };
            return {
              body: {
                conversationId,
                message: enrichedMessage,
                locale,
                trigger,
              },
            };
          }
        }

        return {
          body: { conversationId, message: lastMessage, locale, trigger },
        };
      },
    }),
    messageMetadataSchema: chatMessageMetadataSchema,
    onToolCall: ({ toolCall }) => {
      if (toolCall.toolName !== "save_preference") return;
      const parsed = savePreferenceInputSchema.safeParse(toolCall.input);
      if (!parsed.success) return;
      mergePreferences(parsed.data.preferences).catch((error: unknown) => {
        console.error("Failed to save preferences", error);
        captureException(error);
      });
    },
    onFinish: ({ messages }) => {
      const conversationId = findConversationIdFromMessages(messages);
      if (conversationId) {
        setStoredConversationId(locale, conversationId);
      }
    },
  });

  // Warm the preferences cache from IndexedDB on mount so it's available
  // for the transport to inject into the first message of a new conversation.
  // Uses the shared ready-promise so the sendMessage wrapper below reuses
  // this in-flight load instead of kicking off a duplicate IDB read.
  useEffect(() => {
    getPreferencesContextReady().catch(() => {});
  }, []);

  // Wrap sendMessage so the first send always waits for the preferences
  // cache to be populated. Without this, a user who hits Enter before the
  // mount-time IDB load resolves would silently lose saved preferences for
  // the entire conversation — the transport only injects preferences on the
  // first message, so a missed first send can never be recovered.
  // Do not use `typeof chatResult` in this type. React Compiler 1.0.0 then
  // compiles this function incorrectly, and `sendMessage` becomes undefined.
  async function sendMessage(
    ...args: Parameters<UseChatHelpers<ChatUIMessage>["sendMessage"]>
  ) {
    // Capture before the await, so the event records when the user sent the message.
    captureMessageSend({ messageCount: chatResult.messages.length, locale });
    await getPreferencesContextReady().catch(() => null);
    return chatResult.sendMessage(...args);
  }

  // Derive previousConversationId: show the stored conversation only when the user
  // hasn't dismissed the banner and hasn't started a new conversation.
  const previousConversationId =
    dismissed || chatResult.messages.length > 0 ? null : storedConversationId;

  const continueConversation = () => {
    if (!storedConversationId) return;
    // De-dupe rapid clicks — the previous in-flight fetch will resolve the
    // banner one way or another.
    if (continueConversationStatus === "pending") return;
    setContinueConversationStatus("pending");
    fetchConversation(storedConversationId)
      .then((result) => {
        if (!result) {
          // 404: conversation gone server-side. Forget it and start fresh.
          clearStoredConversationId(locale);
          setDismissed(true);
          setContinueConversationStatus("idle");
          return;
        }
        chatResult.setMessages(result.messages);
        setDismissed(true);
        setContinueConversationStatus("idle");
      })
      .catch((error: unknown) => {
        // Network / 5xx: surface to the user instead of silently freezing
        // the banner. The user can retry or dismiss.
        console.error("Failed to restore conversation", error);
        setContinueConversationStatus("error");
      });
  };

  const dismissPreviousConversation = () => {
    clearStoredConversationId(locale);
    setDismissed(true);
    setContinueConversationStatus("idle");
  };

  // `chatResult.messages` changes reference on every streaming chunk, but the
  // set of resolved tool outputs only changes when a tool call completes. Cache
  // the derived maps keyed on a fingerprint of tool call IDs, using React's
  // "store info from previous renders" pattern, so downstream components
  // receive stable map references during text streaming. React Compiler cannot
  // memoize this automatically — `messages` is a new array every chunk, so it
  // has no referential equality signal to cache on.
  const fingerprint = toolOutputsFingerprint(chatResult.messages);
  const [cachedToolOutputs, setCachedToolOutputs] = useState(() => ({
    fingerprint,
    maps: accumulateToolOutputs(chatResult.messages),
  }));
  if (cachedToolOutputs.fingerprint !== fingerprint) {
    setCachedToolOutputs({
      fingerprint,
      maps: accumulateToolOutputs(chatResult.messages),
    });
  }

  const mood = findLatestMoodFromMessages(chatResult.messages);

  return {
    ...chatResult,
    sendMessage,
    toolOutputs: cachedToolOutputs.maps,
    previousConversationId,
    continueConversation,
    continueConversationStatus,
    dismissPreviousConversation,
    mood,
  };
}
