"use client";

import { t } from "@tuja/i18n";
import { Section } from "@tuja/ui/components/section";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { Reasoning } from "../decisions/decisions-schema.ts";
import { LineStory } from "./line-story.tsx";
import { ReasoningSteps } from "./reasoning-steps.tsx";
import { useReasoningWords } from "./use-reasoning-words.ts";

/** All that the map of a view shows, in words: its lines, its steps, and what would turn the conclusion round. */
export function ReasoningInWords({
  viewName,
  reasoning,
  order,
  ifWrongOrder,
}: {
  viewName: string;
  reasoning: Reasoning;
  /** The ids of the steps, in the order to show them. */
  order: readonly string[];
  /** The same for the steps of `reasoning.ifWrong`. */
  ifWrongOrder: readonly string[];
}) {
  const words = useReasoningWords(viewName);
  const { lines, ifWrong } = reasoning;
  const steps = (
    <ReasoningSteps reasoning={reasoning} words={words} order={order} />
  );
  if (lines.length === 0) return steps;
  return (
    <div css={stack.section}>
      {lines.map((line) => (
        <LineStory
          key={line.name}
          name={<TeamText>{line.name}</TeamText>}
          title={line.title}
          story={line.story}
        />
      ))}
      <Section
        level={2}
        title={t({ en: "Every step of the map", zh: "图上的每一步" })}
      >
        {steps}
      </Section>
      {ifWrong === null ? null : (
        <div css={stack.group}>
          <LineStory
            name={t({
              en: "Has not happened, and would turn the conclusion round",
              zh: "还没有发生，发生了结论就要反过来",
            })}
            title={ifWrong.title}
            story={ifWrong.story}
          />
          <ReasoningSteps
            reasoning={{ ...ifWrong, weakest: null }}
            words={{ ...words, conclusion: words.instead }}
            order={ifWrongOrder}
          />
        </div>
      )}
    </div>
  );
}
