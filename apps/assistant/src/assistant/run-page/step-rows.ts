import type { AgentStepRecord } from "../agent/types.ts";

type Call = AgentStepRecord["calls"][number];
type Result = AgentStepRecord["results"][number];

/** One row of a run's page. `id`s are positions in the steps, which only grow, so a row keeps its id. */
export type StepRow = { id: string } & (
  | { kind: "step"; index: number }
  | { kind: "thinking"; text: string }
  | { kind: "text"; text: string }
  | {
      kind: "tool";
      call: Call | null;
      result: Result | null;
      /** The message of a result that is a refused or failed call's `{ error }`. */
      error: string | null;
    }
);

function toolRow(
  id: string,
  call: Call | null,
  result: Result | null,
): StepRow {
  return {
    id,
    kind: "tool",
    call,
    result,
    error: result === null ? null : errorOf(result.output),
  };
}

/**
 * The rows of a run's steps, in order: each step starts with its number,
 * then what the model thought, what it wrote, and each tool call with what
 * the call gave back. A result with no call in its step stands alone.
 */
export function stepRows(steps: readonly AgentStepRecord[]): StepRow[] {
  const rows: StepRow[] = [];
  steps.forEach((step, index) => {
    const id = String(index);
    rows.push({ id: `${id}-step`, kind: "step", index });
    if (step.reasoning) {
      rows.push({
        id: `${id}-thinking`,
        kind: "thinking",
        text: step.reasoning,
      });
    }
    if (step.text)
      rows.push({ id: `${id}-text`, kind: "text", text: step.text });
    const results = new Map(step.results.map((result) => [result.id, result]));
    for (const call of step.calls) {
      rows.push(
        toolRow(`${id}-call-${call.id}`, call, results.get(call.id) ?? null),
      );
      results.delete(call.id);
    }
    for (const result of results.values()) {
      rows.push(toolRow(`${id}-result-${result.id}`, null, result));
    }
  });
  return rows;
}

/** A stored value, which is JSON unless it was cut, pretty-printed when it can be read. */
export function prettyValue(stored: string): string {
  try {
    return JSON.stringify(JSON.parse(stored), null, 2);
  } catch {
    return stored;
  }
}

/** The message of a stored result that is the `{ error }` a refused or failed call gives the model; else null. */
function errorOf(stored: string): string | null {
  try {
    const value: unknown = JSON.parse(stored);
    return typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 1 &&
      "error" in value &&
      typeof value.error === "string"
      ? value.error
      : null;
  } catch {
    return null;
  }
}
