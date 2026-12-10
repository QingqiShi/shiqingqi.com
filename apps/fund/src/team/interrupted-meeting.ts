import { z } from "zod";

const eventSchema = z.object({
  event: z.string(),
  agent: z.string().optional(),
  teamSession: z.string().optional(),
  kind: z.string().optional(),
  cut: z.boolean().optional(),
  failed: z.boolean().optional(),
});

function parsed(line: string): z.infer<typeof eventSchema> | undefined {
  try {
    return eventSchema.parse(JSON.parse(line));
  } catch {
    return undefined;
  }
}

/**
 * Finds a meeting that a runner process left unfinished and that the PM has
 * not been told about, in the lines of the runner events of team session
 * `teamSessionId`. Returns undefined when there is none. Otherwise it
 * returns the agent that the PM called on and who had not spoken, if there
 * was one. The PM is told on its first turn of the next runner process. So
 * the meeting counts as untold until a turn of the PM ends without failure
 * in a later runner process. When a runner process stops before that, the
 * runner process after it tells the PM.
 */
export function interruptedMeeting(
  lines: readonly string[],
  teamSessionId: string,
): { calledOn: string | undefined } | undefined {
  const events = lines.flatMap((line) => parsed(line) ?? []);
  if (events[0]?.teamSession !== teamSessionId) return undefined;
  let going = false;
  let calledOn: string | undefined;
  let pm: string | undefined;
  let untold: { calledOn: string | undefined } | undefined;
  for (const { event, agent, kind, cut, failed } of events) {
    if (event === "day_open") {
      if (going) untold = { calledOn };
      going = false;
      calledOn = undefined;
    } else if (event === "meeting_end" && cut !== true) {
      going = false;
      calledOn = undefined;
    } else if (event === "meeting_start") {
      going = true;
      calledOn = undefined;
      pm = agent;
      untold = undefined;
    } else if (event === "called_on") {
      calledOn = agent;
    } else if (
      agent === calledOn &&
      (event === "called_on_unused" || (event === "entry" && kind === "said"))
    ) {
      calledOn = undefined;
    } else if (event === "turn_end" && agent === pm && failed !== true) {
      untold = undefined;
    }
  }
  return going ? { calledOn } : untold;
}
