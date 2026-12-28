import {
  IF_WRONG_MAX,
  LINE_NAME_MAX_CHARACTERS,
  LINE_STORY_MAX_CHARACTERS,
  LINE_TITLE_MAX_CHARACTERS,
  STEP_AREA_MAX_CHARACTERS,
  STEP_FIGURE_MAX_CHARACTERS,
  STEP_LABEL_MAX_CHARACTERS,
  VIEW_STEPS_MAX,
} from "../runner/runner-tool-inputs.ts";
import { ServerError, optionalText, requireText } from "../server-error.ts";
import {
  CONCLUSION,
  type CauseMap,
  type Reasoning,
  type ReasoningLine,
  type ReasoningLink,
  type ReasoningStep,
} from "./decisions-schema.ts";
import { riskKey } from "./risk-key.ts";

interface CauseMapInput {
  steps: (Omit<ReasoningStep, "area" | "figure" | "push" | "view"> & {
    area: string;
    figure?: string;
    push: NonNullable<ReasoningStep["push"]>;
    view?: string;
  })[];
  links: (Omit<ReasoningLink, "how"> & { how: string })[];
}

export interface ReasoningInput extends CauseMapInput {
  lines: ReasoningLine[];
  ifWrong: CauseMapInput & { title: string; story: string };
  weakest: { step: string; from?: string; why: string };
  weighing: string;
}

function refuse(code: string, message: string): never {
  throw new ServerError(400, code, message);
}

function shortText(value: string, name: string, max: number): string {
  const text = requireText(value, name);
  return text.length > max
    ? refuse(
        "text_too_long",
        `The ${name} has at most ${String(max)} characters: this one has ${String(text.length)}.`,
      )
    : text;
}

export function readStepLabel(value: string, id: string): string {
  return shortText(value, `label of the step ${id}`, STEP_LABEL_MAX_CHARACTERS);
}

export function readStepArea(value: string, id: string): string {
  return shortText(value, `area of the step ${id}`, STEP_AREA_MAX_CHARACTERS);
}

export function readStepFigure(value: string, id: string): string {
  return shortText(
    value,
    `figure of the step ${id}`,
    STEP_FIGURE_MAX_CHARACTERS,
  );
}

/** The checks of the words of a line, or of ifWrong. `of` names it in a refusal. */
export const readLineWords = {
  name: (value: string, of: string) =>
    shortText(value, `name of ${of}`, LINE_NAME_MAX_CHARACTERS),
  title: (value: string, of: string) =>
    shortText(value, `title of ${of}`, LINE_TITLE_MAX_CHARACTERS),
  story: (value: string, of: string) =>
    shortText(value, `story of ${of}`, LINE_STORY_MAX_CHARACTERS),
};

function readSteps(
  steps: CauseMapInput["steps"],
  min: number,
  max: number,
): ReasoningStep[] {
  if (steps.length < min || steps.length > max) {
    refuse(
      "steps_count",
      `Give ${String(min)} to ${String(max)} steps: these are ${String(steps.length)}.`,
    );
  }
  return steps.map((given, index): ReasoningStep => {
    const id = riskKey(
      requireText(given.id, `id for step ${String(index + 1)}`),
    );
    if (id === CONCLUSION) {
      refuse(
        "reserved_step_id",
        `No step has the id ${CONCLUSION}: it stands for the end of the map, as the end of a link.`,
      );
    }
    const view = optionalText(given.view);
    const figure = optionalText(given.figure);
    return {
      id,
      label: readStepLabel(given.label, id),
      area: readStepArea(given.area, id),
      figure: figure === null ? null : readStepFigure(figure, id),
      step: requireText(given.step, `text for the step ${id}`),
      evidence: requireText(given.evidence, `evidence for the step ${id}`),
      kind: given.kind,
      push: given.push,
      view: view === null ? null : riskKey(view),
    };
  });
}

function readLinks(
  links: CauseMapInput["links"],
  ids: ReadonlySet<string>,
): ReasoningLink[] {
  const seen = new Set<string>();
  return links.map((given) => {
    const from = riskKey(given.from);
    const to = riskKey(given.to);
    const name = `link from ${from} to ${to}`;
    const unknown = [from, ...(to === CONCLUSION ? [] : [to])].find(
      (id) => !ids.has(id),
    );
    if (unknown !== undefined) {
      refuse(
        "unknown_step",
        `The ${name} names ${unknown === "" ? "an empty id" : unknown}, which is not the id of a step on the same map.`,
      );
    }
    if (from === to) {
      refuse("link_to_itself", `The ${name} leads from a step to itself.`);
    }
    if (seen.has(name)) refuse("repeated_link", `The ${name} is given twice.`);
    seen.add(name);
    return { from, to, how: requireText(given.how, `how for the ${name}`) };
  });
}

/** The steps of `ids` that do not lead to the conclusion through links between steps of `ids`. */
function notLeading(
  ids: readonly string[],
  links: readonly ReasoningLink[],
): string[] {
  const reached = new Set<string>([CONCLUSION]);
  // A set visits what is added to it during the visit.
  for (const id of reached) {
    for (const link of links) {
      if (link.to === id && ids.includes(link.from)) reached.add(link.from);
    }
  }
  return ids.filter((id) => !reached.has(id));
}

function readMap(
  input: CauseMapInput,
  { min, max, name }: { min: number; max: number; name: string },
): CauseMap {
  const steps = readSteps(input.steps, min, max);
  const ids = steps.map(({ id }) => id);
  const links = readLinks(input.links, new Set(ids));
  const loose = notLeading(ids, links);
  if (loose.length > 0) {
    refuse(
      "step_without_conclusion",
      `Every step of ${name} leads to its ${CONCLUSION} through its links. These do not: ${loose.join(", ")}.`,
    );
  }
  return { steps, links };
}

/** The checks of the lines: each leads to the conclusion on its own steps, and every step is in a line. */
function readLines(
  lines: ReasoningInput["lines"],
  { steps, links }: CauseMap,
): ReasoningLine[] {
  const ids = steps.map(({ id }) => id);
  const read = lines.map((line, index): ReasoningLine => {
    const of = `line ${String(index + 1)}`;
    const own = [...new Set(line.steps.map(riskKey))];
    const unknown = own.find((id) => !ids.includes(id));
    if (unknown !== undefined) {
      refuse(
        "unknown_step",
        `The steps of ${of} name ${unknown === "" ? "an empty id" : unknown}, which is not the id of a step.`,
      );
    }
    const loose = notLeading(own, links);
    if (loose.length > 0) {
      refuse(
        "line_without_conclusion",
        `The steps of ${of} lead to the ${CONCLUSION} through links between them. These do not: ${loose.join(", ")}.`,
      );
    }
    return {
      name: readLineWords.name(line.name, of),
      title: readLineWords.title(line.title, of),
      story: readLineWords.story(line.story, of),
      steps: own,
    };
  });
  const outside = ids.filter(
    (id) => !read.some((line) => line.steps.includes(id)),
  );
  if (outside.length > 0) {
    refuse(
      "step_without_line",
      `Every step is in a line. These are in none: ${outside.join(", ")}.`,
    );
  }
  return read;
}

/** Refuses every text that is too long at once, because each new try sends the whole map again. */
function refuseLongTexts({ steps, lines, ifWrong }: ReasoningInput) {
  const limited: [name: string, text: string, max: number][] = [
    ...[...steps, ...ifWrong.steps].flatMap(
      ({ id, label, area, figure }): [string, string, number][] => [
        [`label of the step ${id}`, label, STEP_LABEL_MAX_CHARACTERS],
        [`area of the step ${id}`, area, STEP_AREA_MAX_CHARACTERS],
        [`figure of the step ${id}`, figure ?? "", STEP_FIGURE_MAX_CHARACTERS],
      ],
    ),
    ...lines.flatMap(
      ({ name, title, story }, index): [string, string, number][] => {
        const of = `line ${String(index + 1)}`;
        return [
          [`name of ${of}`, name, LINE_NAME_MAX_CHARACTERS],
          [`title of ${of}`, title, LINE_TITLE_MAX_CHARACTERS],
          [`story of ${of}`, story, LINE_STORY_MAX_CHARACTERS],
        ];
      },
    ),
    ["title of ifWrong", ifWrong.title, LINE_TITLE_MAX_CHARACTERS],
    ["story of ifWrong", ifWrong.story, LINE_STORY_MAX_CHARACTERS],
  ];
  const long = limited.filter(([, text, max]) => text.trim().length > max);
  if (long.length > 0) {
    refuse(
      "text_too_long",
      `Some texts are too long: ${long
        .map(
          ([name, text, max]) =>
            `the ${name} has ${String(text.trim().length)} characters, and it can have ${String(max)}`,
        )
        .join("; ")}.`,
    );
  }
}

/** The checks of a view's reasoning: its links join steps that exist, every step leads to the conclusion, and its lines tell the whole map. */
export function readReasoning(input: ReasoningInput): Reasoning {
  refuseLongTexts(input);
  const map = readMap(input, { min: 2, max: VIEW_STEPS_MAX, name: "the map" });
  const against = readMap(input.ifWrong, {
    min: 1,
    max: IF_WRONG_MAX,
    name: "ifWrong",
  });
  const all = [...map.steps, ...against.steps].map(({ id }) => id);
  const repeated = all.find((id, index) => all.indexOf(id) !== index);
  if (repeated !== undefined) {
    refuse("repeated_step_id", `Two steps have the id ${repeated}.`);
  }
  const step = riskKey(input.weakest.step);
  const givenFrom = optionalText(input.weakest.from);
  const from = givenFrom === null ? null : riskKey(givenFrom);
  if (from === null && !map.steps.some(({ id }) => id === step)) {
    refuse(
      "unknown_weakest_step",
      `weakest.step is the id of a step, not ${step}.`,
    );
  }
  if (
    from !== null &&
    !map.links.some((link) => link.from === from && link.to === step)
  ) {
    refuse(
      "unknown_weakest_link",
      `weakest names a link from ${from} to ${step}, and links has none.`,
    );
  }
  return {
    ...map,
    lines: readLines(input.lines, map),
    ifWrong: {
      title: readLineWords.title(input.ifWrong.title, "ifWrong"),
      story: readLineWords.story(input.ifWrong.story, "ifWrong"),
      ...against,
    },
    weakest: { step, from, why: requireText(input.weakest.why, "weakest.why") },
    weighing: requireText(input.weighing, "weighing"),
  };
}
