import {
  CONCLUSION,
  type CauseMap,
  type Reasoning,
} from "../decisions/decisions-schema.ts";

function stepsInWords({ steps, links }: CauseMap, end: string): string {
  const labelOf = new Map(steps.map(({ id, label }) => [id, label]));
  return steps
    .map(({ id, label, area, figure, step }) =>
      [
        `- ${[label, area, figure].filter((text) => text !== null).join(" | ")}`,
        `  ${step}`,
        ...links
          .filter(({ from }) => from === id)
          .map(
            ({ to, how }) =>
              `  leads to "${to === CONCLUSION ? end : (labelOf.get(to) ?? to)}"${how === null ? "" : `: ${how}`}`,
          ),
      ].join("\n"),
    )
    .join("\n");
}

/** A view's map as text, for a translator who needs to know what a part of it means. */
export function mapInWords(
  title: string,
  { lines, ifWrong, ...map }: Reasoning,
): string {
  return [
    `Conclusion: ${title}`,
    ...lines.map((line) => `Line "${line.name}": ${line.title}\n${line.story}`),
    `Steps (label | area | figure):\n${stepsInWords(map, title)}`,
    ...(ifWrong === null
      ? []
      : [
          `What has not happened and would turn the conclusion round: ${ifWrong.title}\n${ifWrong.story}\n${stepsInWords(ifWrong, ifWrong.title)}`,
        ]),
  ].join("\n\n");
}
