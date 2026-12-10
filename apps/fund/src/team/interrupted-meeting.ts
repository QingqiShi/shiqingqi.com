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
 * The meeting of the team session `teamSessionId` that a runner process did
 * not finish and of which the PM has not been told, from the lines of the
 * team session's runner events: undefined when there is none, else the
 * agent whom the PM called on and who had not spoken, if there was one. The
 * PM is told on its first turn of the next runner process, so the meeting
 * counts until a turn of the PM ends well in a later runner process: a
 * runner process that stops before that leaves it for the runner process
 * after.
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
