import type { CauseMap, Reasoning } from "../decisions/decisions-schema.ts";

const stepTexts = ({ steps, links }: CauseMap) => [
  steps.map(({ label, area, figure, step, evidence }) => [
    label,
    area,
    figure,
    step,
    evidence,
  ]),
  links.map(({ how }) => how),
];

/** The texts that the map of a view shows with its lines and its steps. */
export function mapTexts({
  lines,
  ifWrong,
  weakest,
  ...map
}: Reasoning): string[] {
  return [
    lines.map(({ name, title, story }) => [name, title, story]),
    stepTexts(map),
    ifWrong === null ? [] : [ifWrong.title, ifWrong.story, stepTexts(ifWrong)],
    weakest.why,
  ]
    .flat(4)
    .filter((text) => text !== null);
}
