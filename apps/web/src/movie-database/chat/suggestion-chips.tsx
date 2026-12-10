"use client";

import { Button } from "@tuja/ui/components/button";
import { justify } from "@tuja/ui/primitives/flex.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { use } from "react";
import { ChatActionsContext } from "./chat-actions-context";

interface SuggestionChipsProps {
  suggestions: ReadonlyArray<string>;
  groupLabel: string;
  onSelect?: (text: string) => void;
  /**
   * When true, every chip is disabled, as ChatTextarea is when it gets
   * `disabled`. Callers pass it while the chat is busy, so that a click does
   * not queue another message.
   */
  disabled?: boolean;
}

export function SuggestionChips({
  suggestions,
  groupLabel,
  onSelect,
  disabled,
}: SuggestionChipsProps) {
  const chatActions = use(ChatActionsContext);
  const handleSelect = onSelect ?? chatActions?.sendMessage;

  return (
    <div
      role="group"
      aria-label={groupLabel}
      css={[cluster.tight, justify.center]}
    >
      {suggestions.map((text) => (
        <Button
          key={text}
          look="outline"
          size="sm"
          onClick={() => handleSelect?.(text)}
          disabled={disabled}
        >
          {text}
        </Button>
      ))}
    </div>
  );
}
