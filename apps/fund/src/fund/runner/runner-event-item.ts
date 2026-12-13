import { z } from "zod";

/** The format of a runner event item in an events stream. Raise it when the format changes, so that a browser never keeps a sealed segment of an older one. */
export const RUNNER_EVENTS_VERSION = 1;

/** The longest string that a runner event item holds. */
export const EVENT_FIELD_LENGTH = 200;

/** One runner event, as the runner writes it to its runner process's events stream: turns, tool calls, the sub-agents at work and the few words that name each one's task, how full each agent's context window is, never the text of what was said. `beat` says that the runner process is alive. */
export const runnerEventItem = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  agent: z.string().min(1).max(EVENT_FIELD_LENGTH).optional(),
  event: z.string().min(1).max(64),
  fields: z.record(
    z.string().max(64),
    z.union([
      z.string().max(EVENT_FIELD_LENGTH),
      z.number(),
      z.boolean(),
      z
        .array(z.union([z.string().max(EVENT_FIELD_LENGTH), z.number()]))
        .max(5_000)
        .readonly(),
    ]),
  ),
});

export type RunnerEventItem = z.infer<typeof runnerEventItem>;
