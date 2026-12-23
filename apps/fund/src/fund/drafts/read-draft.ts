import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import { runnerRequests } from "../runner/runner-requests-schema.ts";
import type { Draft } from "./types.ts";

const INSTANTS = new Set(["writtenAt", "outcomeAt"]);

const answerSchema = z.object({
  draft: z.custom<Draft>((value) => typeof value === "object").optional(),
});

/** The draft that the runner call `requestId` gave, or null when that call gave none or its answer is no longer kept. */
export async function readDraft(
  db: FundDb,
  requestId: string,
): Promise<Draft | null> {
  if (!z.uuid().safeParse(requestId).success) return null;
  const body = (
    await db
      .select({ body: runnerRequests.body })
      .from(runnerRequests)
      .where(
        and(eq(runnerRequests.id, requestId), eq(runnerRequests.status, 200)),
      )
  ).at(0)?.body;
  if (body == null) return null;
  const answer = answerSchema.safeParse(
    JSON.parse(body, (key, value: unknown) =>
      INSTANTS.has(key) && typeof value === "string" ? new Date(value) : value,
    ),
  );
  return answer.data?.draft ?? null;
}
