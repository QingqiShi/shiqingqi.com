"use client";

import { Badge } from "@tuja/ui/components/badge";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { LinkedStep } from "./links-of-step.ts";
import type { ReasoningWords } from "./use-reasoning-words.ts";

/** One cause or one effect of a step: its name, and how the one causes the other. */
export function LinkedStepText({
  linked: { step, how, isWeakest },
  words,
}: {
  linked: LinkedStep;
  words: ReasoningWords;
}) {
  return (
    <span css={stack.text}>
      <Text as="span" weight="semibold">
        {step === null ? words.conclusion : <TeamText>{step.label}</TeamText>}
      </Text>
      {how === null ? null : (
        <Text as="span">
          <TeamText>{how}</TeamText>
        </Text>
      )}
      {isWeakest ? (
        <span>
          <Badge size="sm" intent="warning">
            {words.weakest}
          </Badge>
        </span>
      ) : null}
    </span>
  );
}
