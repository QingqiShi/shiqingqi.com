"use client";

import { Badge } from "@tuja/ui/components/badge";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { TeamTextSwap } from "#src/translation/team-text.tsx";
import type { ReasoningStep } from "../decisions/decisions-schema.ts";
import { useAreaText } from "./use-area-text.ts";
import type { ReasoningWords } from "./use-reasoning-words.ts";

const INTENTS = { up: "info", down: "destructive", mixed: "neutral" } as const;

/** Who does a step, what kind it is, which way it pushes, and whether it is the weakest. */
export function StepBadges({
  step,
  isWeakest,
  words,
}: {
  step: ReasoningStep;
  isWeakest: boolean;
  words: ReasoningWords;
}) {
  const { kind, push } = step;
  const area = useAreaText(step);
  return (
    <span css={cluster.inline}>
      {area === null ? null : (
        <Badge size="sm" intent="neutral">
          <TeamTextSwap {...area} />
        </Badge>
      )}
      <Badge size="sm" intent="neutral">
        {words.kind[kind]}
      </Badge>
      {push === null ? null : (
        <Badge size="sm" intent={INTENTS[push]}>
          {words.push[push]}
        </Badge>
      )}
      {isWeakest ? (
        <Badge size="sm" intent="warning">
          {words.weakest}
        </Badge>
      ) : null}
    </span>
  );
}
