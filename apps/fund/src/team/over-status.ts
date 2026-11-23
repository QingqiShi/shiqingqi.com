import { z } from "zod";
import type { PlatformClient } from "./platform-client.ts";

const meetingsSchema = z.object({
  meetings: z.array(z.object({ date: z.string(), status: z.string() })),
});
const refusalSchema = z.object({ error: z.object({ code: z.string() }) });

/** The status of the day of `date` when it is over, with no change to the platform. */
export async function overStatus(
  platform: PlatformClient,
  date: string,
  seatId: string,
): Promise<string | null> {
  const answer = await platform.call("list_meetings", {}, seatId);
  if (!answer.ok) {
    // Before the fund's first day the platform has no roster, and refuses every seat.
    if (
      refusalSchema.safeParse(answer.body).data?.error.code === "unknown_seat"
    ) {
      return null;
    }
    throw new Error(
      `list_meetings failed with ${String(answer.status)}: ${JSON.stringify(answer.body).slice(0, 500)}`,
    );
  }
  const { meetings } = meetingsSchema.parse(answer.body);
  const status = meetings.find((meeting) => meeting.date === date)?.status;
  return status === "closed" || status === "abandoned" ? status : null;
}
