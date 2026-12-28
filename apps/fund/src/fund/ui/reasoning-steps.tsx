"use client";

import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type {
  Reasoning,
  ReasoningStep,
} from "../decisions/decisions-schema.ts";
import { LinkedStepText } from "./linked-step-text.tsx";
import {
  isWeakestStep,
  linksOfStep,
  type LinkedStep,
} from "./links-of-step.ts";
import { StepBadges } from "./step-badges.tsx";
import {
  useReasoningWords,
  type ReasoningWords,
} from "./use-reasoning-words.ts";

function LinkedSteps({
  title,
  linked,
  words,
}: {
  title: string;
  linked: readonly LinkedStep[];
  words: ReasoningWords;
}) {
  // The links of a former straight chain say nothing that the order of the steps does not.
  if (linked.every(({ how }) => how === null)) return null;
  return (
    <Section level={3} title={title}>
      <div css={stack.item}>
        {linked.map((one) => (
          <LinkedStepText
            key={one.step?.id ?? "conclusion"}
            linked={one}
            words={words}
          />
        ))}
      </div>
    </Section>
  );
}

function StepInWords({
  step,
  position,
  reasoning,
  words,
}: {
  step: ReasoningStep;
  position: number;
  reasoning: Reasoning;
  words: ReasoningWords;
}) {
  const { causes, effects } = linksOfStep(reasoning, step.id);
  const isWeakest = isWeakestStep(reasoning, step.id);
  // The why of a weakest link stands with the step that it leads from.
  const hasWeakest = isWeakest || effects.some((linked) => linked.isWeakest);
  return (
    <ListRow
      wrap
      leading={String(position)}
      leadingSize="sm"
      leadingShape="circle"
      extra={<StepBadges step={step} isWeakest={isWeakest} words={words} />}
      below={
        <div css={[stack.item, fill.inline]}>
          {step.step === step.label ? null : (
            <Text as="p">
              <TeamText>{step.step}</TeamText>
            </Text>
          )}
          <LinkedSteps title={words.why} linked={causes} words={words} />
          <LinkedSteps title={words.next} linked={effects} words={words} />
          <Disclosure
            look="inline"
            summary={
              hasWeakest
                ? t({
                    en: "Evidence, and what may be wrong",
                    zh: "依据，以及可能出错的原因",
                  })
                : words.evidence
            }
          >
            <div css={stack.item}>
              <Text>
                <TeamText>{step.evidence}</TeamText>
              </Text>
              {hasWeakest ? (
                <Section
                  level={4}
                  title={isWeakest ? words.mayBeWrong : words.weakestMayBeWrong}
                >
                  <Text>
                    <TeamText>{reasoning.weakest.why}</TeamText>
                  </Text>
                </Section>
              ) : null}
            </div>
          </Disclosure>
        </div>
      }
    >
      {step.step === step.label ? (
        <TeamText>{step.label}</TeamText>
      ) : (
        <span css={typeRole.h3}>
          <TeamText>{step.label}</TeamText>
        </span>
      )}
    </ListRow>
  );
}

/** Every step of a view's map in words, in the order of the map's rows, each with its causes, its effects and its evidence. */
export function ReasoningSteps({
  viewName,
  reasoning,
  order,
}: {
  viewName: string;
  reasoning: Reasoning;
  /** The ids of the steps. */
  order: readonly string[];
}) {
  const words = useReasoningWords(viewName);
  return (
    <List form="plain">
      {order.flatMap((id, index) => {
        const step = reasoning.steps.find((other) => other.id === id);
        return step === undefined
          ? []
          : [
              <StepInWords
                key={id}
                step={step}
                position={index + 1}
                reasoning={reasoning}
                words={words}
              />,
            ];
      })}
    </List>
  );
}
