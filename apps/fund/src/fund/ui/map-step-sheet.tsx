"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useEffect, useRef } from "react";
import { TeamText } from "#src/translation/team-text.tsx";
import type { ReasoningStep } from "../decisions/decisions-schema.ts";
import { LinkRow } from "./link-row.tsx";
import { LinkedStepText } from "./linked-step-text.tsx";
import {
  isWeakestStep,
  linksOfStep,
  type LinkedStep,
  type ShownMap,
} from "./links-of-step.ts";
import { scrollerOf } from "./scroller-of.ts";
import { StepBadges } from "./step-badges.tsx";
import type { ReasoningWords } from "./use-reasoning-words.ts";
import { viewPagePath } from "./view-page-path.ts";

function LinkedSteps({
  title,
  linked,
  words,
  onOpen,
}: {
  title: string;
  linked: readonly LinkedStep[];
  words: ReasoningWords;
  onOpen: (id: string) => void;
}) {
  if (linked.length === 0) return null;
  return (
    <Section level={3} title={title}>
      <List form="plain">
        {linked.map((one) => {
          const { step } = one;
          return step === null ? (
            <ListRow key="conclusion" wrap>
              <LinkedStepText linked={one} words={words} />
            </ListRow>
          ) : (
            <ListRow
              key={step.id}
              wrap
              onClick={() => {
                onOpen(step.id);
              }}
            >
              <LinkedStepText linked={one} words={words} />
            </ListRow>
          );
        })}
      </List>
    </Section>
  );
}

function StepContent({
  step,
  reasoning,
  words,
  onOpen,
}: {
  step: ReasoningStep;
  reasoning: ShownMap;
  words: ReasoningWords;
  onOpen: (id: string) => void;
}) {
  const { causes, effects } = linksOfStep(reasoning, step.id);
  const isWeakest = isWeakestStep(reasoning, step.id);
  const hasWeakest =
    isWeakest || [...causes, ...effects].some((linked) => linked.isWeakest);
  return (
    <>
      <div css={stack.item}>
        <StepBadges step={step} isWeakest={isWeakest} words={words} />
        {step.step === step.label ? null : (
          <Text as="p">
            <TeamText>{step.step}</TeamText>
          </Text>
        )}
      </div>
      <LinkedSteps
        title={words.why}
        linked={causes}
        words={words}
        onOpen={onOpen}
      />
      <LinkedSteps
        title={words.next}
        linked={effects}
        words={words}
        onOpen={onOpen}
      />
      {hasWeakest && reasoning.weakest !== null ? (
        <Section
          level={3}
          title={isWeakest ? words.mayBeWrong : words.weakestMayBeWrong}
        >
          <Text as="p">
            <TeamText>{reasoning.weakest.why}</TeamText>
          </Text>
        </Section>
      ) : null}
      <Section level={3} title={words.evidence}>
        <Text as="p">
          <TeamText>{step.evidence}</TeamText>
        </Text>
      </Section>
      {step.view === null ? null : (
        <List form="plain">
          <LinkRow path={viewPagePath(step.view)}>
            {t({
              en: "The view that works this out",
              zh: "推出这一步的大判断",
            })}
          </LinkRow>
        </List>
      )}
    </>
  );
}

/** One step of a map in full, with its causes and its effects. A press on one of them opens that step in its place. */
export function MapStepSheet({
  step,
  reasoning,
  words,
  onOpen,
  onClose,
  liftFrom,
}: {
  /** The step that shows; null closes the sheet. */
  step: ReasoningStep | null;
  reasoning: ShownMap;
  words: ReasoningWords;
  onOpen: (id: string) => void;
  onClose: () => void;
  liftFrom: () => HTMLElement | null;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<string | null>(null);
  const id = step?.id ?? null;
  // The row that was pressed goes away with the step before, so the focus moves to the new step.
  useEffect(() => {
    if (id !== null && shownRef.current !== null) {
      scrollerOf(contentRef.current)?.scrollTo({ top: 0 });
      contentRef.current?.focus({ preventScroll: true });
    }
    shownRef.current = id;
  }, [id]);
  return (
    <Sheet
      isOpen={step !== null}
      onClose={onClose}
      closeLabel={t({ en: "Close", zh: "关闭" })}
      liftFrom={liftFrom}
      title={
        step === null ? "" : <TeamText key={step.id}>{step.label}</TeamText>
      }
    >
      <div ref={contentRef} tabIndex={-1} css={stack.group}>
        {step === null ? null : (
          <StepContent
            key={step.id}
            step={step}
            reasoning={reasoning}
            words={words}
            onOpen={onOpen}
          />
        )}
      </div>
    </Sheet>
  );
}
