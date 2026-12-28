import {
  STEP_AREA_MAX_CHARACTERS,
  STEP_LABEL_MAX_CHARACTERS,
  VIEW_STEPS_MAX,
} from "../runner/runner-tool-inputs.ts";
import { ServerError, optionalText, requireText } from "../server-error.ts";
import {
  CONCLUSION,
  type Reasoning,
  type ReasoningLink,
  type ReasoningStep,
} from "./decisions-schema.ts";
import { riskKey } from "./risk-key.ts";

export interface ReasoningInput {
  steps: (Omit<ReasoningStep, "area" | "push" | "view"> & {
    area: string;
    push: NonNullable<ReasoningStep["push"]>;
    view?: string;
  })[];
  links: (Omit<ReasoningLink, "how"> & { how: string })[];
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
        "step_text_too_long",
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

function readSteps(steps: ReasoningInput["steps"]): ReasoningStep[] {
  if (steps.length < 2 || steps.length > VIEW_STEPS_MAX) {
    refuse(
      "steps_count",
      `Give 2 to ${String(VIEW_STEPS_MAX)} steps: these are ${String(steps.length)}.`,
    );
  }
  const read = steps.map((given, index): ReasoningStep => {
    const id = riskKey(
      requireText(given.id, `id for step ${String(index + 1)}`),
    );
    if (id === CONCLUSION) {
      refuse(
        "reserved_step_id",
        `No step has the id ${CONCLUSION}: it stands for the view's title, as the end of a link.`,
      );
    }
    const view = optionalText(given.view);
    return {
      id,
      label: readStepLabel(given.label, id),
      area: readStepArea(given.area, id),
      step: requireText(given.step, `text for the step ${id}`),
      evidence: requireText(given.evidence, `evidence for the step ${id}`),
      kind: given.kind,
      push: given.push,
      view: view === null ? null : riskKey(view),
    };
  });
  const ids = read.map(({ id }) => id);
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (repeated !== undefined) {
    refuse("repeated_step_id", `Two steps have the id ${repeated}.`);
  }
  return read;
}

function readLinks(
  links: ReasoningInput["links"],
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
        `The ${name} names ${unknown === "" ? "an empty id" : unknown}, which is not the id of a step.`,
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

/** The steps from which the links lead to the conclusion. */
function leadingToConclusion(links: readonly ReasoningLink[]): Set<string> {
  const reached = new Set<string>([CONCLUSION]);
  // A set visits what is added to it during the visit.
  for (const id of reached) {
    for (const link of links) if (link.to === id) reached.add(link.from);
  }
  return reached;
}

/** The checks of a view's map: its links join steps that exist, and every step leads to the conclusion. */
export function readReasoning(input: ReasoningInput): Reasoning {
  const steps = readSteps(input.steps);
  const ids = new Set(steps.map(({ id }) => id));
  const links = readLinks(input.links, ids);
  const leading = leadingToConclusion(links);
  const loose = steps.filter(({ id }) => !leading.has(id)).map(({ id }) => id);
  if (loose.length > 0) {
    refuse(
      "step_without_conclusion",
      `Every step leads to the conclusion through its links. These do not: ${loose.join(", ")}.`,
    );
  }
  const step = riskKey(input.weakest.step);
  const givenFrom = optionalText(input.weakest.from);
  const from = givenFrom === null ? null : riskKey(givenFrom);
  if (from === null && !ids.has(step)) {
    refuse(
      "unknown_weakest_step",
      `weakest.step is the id of a step, not ${step}.`,
    );
  }
  if (
    from !== null &&
    !links.some((link) => link.from === from && link.to === step)
  ) {
    refuse(
      "unknown_weakest_link",
      `weakest names a link from ${from} to ${step}, and links has none.`,
    );
  }
  return {
    steps,
    links,
    weakest: { step, from, why: requireText(input.weakest.why, "weakest.why") },
    weighing: requireText(input.weighing, "weighing"),
  };
}
