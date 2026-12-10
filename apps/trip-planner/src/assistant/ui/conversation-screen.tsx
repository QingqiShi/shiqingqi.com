"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { assistantApi } from "#src/assistant/assistant-api.ts";
import { useConversationFailureWords } from "./conversation-entries.tsx";
import { ReadOnlyConversation } from "./conversation.tsx";
import { LoadState, useLoad } from "./load-state.tsx";
import type { TripAssistantModel } from "./use-trip-assistant.ts";

/** An earlier conversation as it reads. */
export function ConversationScreen({ id }: { id: string }) {
  const { loaded, reload } = useLoad(() => assistantApi.conversation(id));
  if (loaded.status !== "ok") {
    return <LoadState loaded={loaded} onRetry={reload} />;
  }
  const { conversation, transcript, links } = loaded.value;
  return (
    <div css={stack.item}>
      {conversation.summary ? (
        <Card padding="sm" css={stack.text}>
          <Text as="p" look="caption" tone="muted">
            {t({ en: "Summary", zh: "小结" })}
          </Text>
          <Text as="p" look="bodySmall" verbatim>
            {conversation.summary}
          </Text>
        </Card>
      ) : null}
      <ReadOnlyConversation
        items={transcript}
        startedAt={conversation.startedAt}
        links={new Set(links)}
      />
    </div>
  );
}

/** Lets the user reopen an earlier conversation, in place of the prompt. */
export function ContinueBar({
  id,
  model,
  onContinued,
}: {
  id: string;
  model: TripAssistantModel;
  onContinued: () => void;
}) {
  const failureWords = useConversationFailureWords();
  return (
    <div css={stack.tight}>
      {model.conversationFailure ? (
        <div role="alert">
          <Text as="p" look="bodySmall" tone="destructive">
            {failureWords[model.conversationFailure]}
          </Text>
        </div>
      ) : (
        <Text as="p" look="caption" tone="muted">
          {t({
            en: "Continuing it ends the conversation you are in now and writes its summary.",
            zh: "接着这段聊，会结束你现在的对话，并为它写好小结。",
          })}
        </Text>
      )}
      <div>
        <Button
          size="sm"
          look="primary"
          disabled={model.isRunning || model.switching !== null}
          loading={model.switching === id}
          onClick={() => {
            void model.reopen(id).then((done) => {
              if (done) onContinued();
            });
          }}
        >
          {t({ en: "Continue this conversation", zh: "接着这段对话聊" })}
        </Button>
      </div>
    </div>
  );
}
