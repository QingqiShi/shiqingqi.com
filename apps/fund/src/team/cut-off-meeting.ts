import { z } from "zod";

const eventSchema = z.object({
  event: z.string(),
  seat: z.string().optional(),
  meeting: z.string().optional(),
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
 * The meeting of the day `meetingId` that a run did not finish and of which
 * the chair has not been told, from the lines of the day's timeline:
 * undefined when there is none, else the seat that had the floor and had
 * not spoken, if there was one. The chair is told on its first turn of the
 * next run, so the meeting counts until a turn of the chair ends well in a
 * later run: a run that stops before that leaves it for the run after.
 */
export function cutOffMeeting(
  lines: readonly string[],
  meetingId: string,
): { floor: string | undefined } | undefined {
  const events = lines.flatMap((line) => parsed(line) ?? []);
  if (events[0]?.meeting !== meetingId) return undefined;
  let going = false;
  let floor: string | undefined;
  let chair: string | undefined;
  let untold: { floor: string | undefined } | undefined;
  for (const { event, seat, kind, cut, failed } of events) {
    if (event === "day_open") {
      if (going) untold = { floor };
      going = false;
      floor = undefined;
    } else if (event === "meeting_end" && cut !== true) {
      going = false;
      floor = undefined;
    } else if (event === "meeting_start") {
      going = true;
      floor = undefined;
      chair = seat;
      untold = undefined;
    } else if (event === "floor") {
      floor = seat;
    } else if (
      seat === floor &&
      (event === "floor_unused" || (event === "entry" && kind === "said"))
    ) {
      floor = undefined;
    } else if (event === "turn_end" && seat === chair && failed !== true) {
      untold = undefined;
    }
  }
  return going ? { floor } : untold;
}

/**
 * The seats of the day `meetingId` that started a turn of which none ended
 * well, from the lines of the day's timeline: a run stopped during the turn
 * that starts their day. Such a seat may count as started by its own
 * entries, yet nothing that waits for it starts its turn again.
 */
export function cutOffStarts(
  lines: readonly string[],
  meetingId: string,
): ReadonlySet<string> {
  const events = lines.flatMap((line) => parsed(line) ?? []);
  if (events[0]?.meeting !== meetingId) return new Set();
  const began = new Set<string>();
  const endedWell = new Set<string>();
  for (const { event, seat, failed } of events) {
    if (seat === undefined) continue;
    if (event === "turn_start") began.add(seat);
    if (event === "turn_end" && failed !== true) endedWell.add(seat);
  }
  return new Set([...began].filter((seat) => !endedWell.has(seat)));
}
