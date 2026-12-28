"use client";

import { t } from "@tuja/i18n";
import { SegmentedControl } from "@tuja/ui/components/segmented-control";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { TeamText } from "#src/translation/team-text.tsx";
import { useTeamTexts } from "#src/translation/use-team-texts.ts";
import type { Reasoning } from "../decisions/decisions-schema.ts";
import { CauseMapView } from "./cause-map-view.tsx";
import type { MapLayout } from "./lay-out-map.ts";
import { LineStory } from "./line-story.tsx";
import { useReasoningWords } from "./use-reasoning-words.ts";
import { ViewTitle } from "./view-title.tsx";

const WHOLE = "whole";
const IF_WRONG = "if-wrong";
/** With more lines than these, the names need the room on a phone. */
const LINE_MARKS = ["①", "②"];

/**
 * The map of cause and effect that a view rests on. Buttons above it pick one
 * line of the reasoning, which then stands out on the map and is told below
 * it, or the map of what would turn the conclusion round. A view written
 * before maps had lines has no buttons.
 */
export function ReasoningMap({
  view: { name, title, reasoning },
  layout,
  ifWrongLayout,
}: {
  view: { name: string; title: string | null; reasoning: Reasoning };
  layout: MapLayout;
  /** The layout of `reasoning.ifWrong`. */
  ifWrongLayout: MapLayout | null;
}) {
  const words = useReasoningWords(name);
  const [shown, setShown] = useState(WHOLE);
  const { lines, ifWrong } = reasoning;
  // The stories are translated together with the map, before a press asks for one.
  const texts = useTeamTexts([
    ...lines.map((line) => line.name),
    ...[...lines, ...(ifWrong === null ? [] : [ifWrong])].flatMap((line) => [
      line.title,
      line.story,
    ]),
  ]);
  const against = t({ en: "If wrong", zh: "反方" });
  const options = [
    { value: WHOLE, label: t({ en: "All", zh: "全图" }) },
    ...lines.map((_, index) => ({
      value: String(index),
      label:
        lines.length > LINE_MARKS.length
          ? texts[index].text
          : `${LINE_MARKS[index]} ${texts[index].text}`,
    })),
    ...(ifWrong === null ? [] : [{ value: IF_WRONG, label: against }]),
  ];
  const line = lines.find((_, index) => String(index) === shown);
  return (
    <div css={stack.item}>
      {options.length === 1 ? null : (
        <SegmentedControl
          options={options}
          value={shown}
          onChange={setShown}
          size="sm"
          fullWidth
          aria-label={t({
            en: "Which part of the reasoning to show",
            zh: "看推理的哪一部分",
          })}
        />
      )}
      {shown === IF_WRONG && ifWrong !== null && ifWrongLayout !== null ? (
        <CauseMapView
          key={IF_WRONG}
          map={{ steps: ifWrong.steps, links: ifWrong.links, weakest: null }}
          layout={ifWrongLayout}
          words={{ ...words, conclusion: words.instead }}
          line={null}
          isHypothetical
          title={<TeamText>{ifWrong.title}</TeamText>}
        >
          <LineStory story={ifWrong.story} />
        </CauseMapView>
      ) : (
        <CauseMapView
          key={WHOLE}
          map={reasoning}
          layout={layout}
          words={words}
          line={line?.steps ?? null}
          title={<ViewTitle name={name} title={title} />}
        >
          {line === undefined ? null : (
            <LineStory key={shown} title={line.title} story={line.story} />
          )}
        </CauseMapView>
      )}
    </div>
  );
}
