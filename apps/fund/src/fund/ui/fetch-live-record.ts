import { z } from "zod";

const liveRecordSchema = z.object({
  status: z.string(),
  record: z.array(
    z.object({
      id: z.string(),
      position: z.number(),
      seat: z.string(),
      kind: z.string(),
      toSeats: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
      at: z.string(),
    }),
  ),
  seats: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      name: z.string(),
      dismissed: z.boolean(),
    }),
  ),
  orders: z.string(),
  activity: z
    .object({
      quietFor: z.number(),
      working: z.array(
        z.object({ seat: z.string(), tool: z.string().nullable() }),
      ),
    })
    .nullable(),
});

export type FetchedLiveRecord = z.infer<typeof liveRecordSchema>;

/** A session's status, its record after the position `after`, the team and the stamp of its orders; null when the site gave no such answer. */
export async function fetchLiveRecord(
  meetingId: string,
  after: number,
): Promise<FetchedLiveRecord | null> {
  const response = await fetch(
    `/api/meetings/${meetingId}/record?after=${String(after)}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (response === null || !response.ok) return null;
  const answer = liveRecordSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data : null;
}
