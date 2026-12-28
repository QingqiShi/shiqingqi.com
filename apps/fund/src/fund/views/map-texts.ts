import type { Reasoning } from "../decisions/decisions-schema.ts";

/** The texts that a view's map and its steps show, for `loadTeamTextSeed`. */
export function mapTexts({ steps, links, weakest }: Reasoning) {
  return [
    steps.map(({ label, area, step, evidence }) => [
      label,
      area,
      step,
      evidence,
    ]),
    links.map(({ how }) => how),
    weakest.why,
  ];
}
