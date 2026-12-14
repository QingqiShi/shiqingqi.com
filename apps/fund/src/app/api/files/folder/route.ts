import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { MAX_PATH_LENGTH } from "#src/fund/files/check-file-path.ts";
import { fileTeamSchema } from "#src/fund/files/file-folder-schema.ts";
import { loadFileFolder } from "#src/fund/views/load-file-folder.ts";

const querySchema = z.object({
  team: fileTeamSchema,
  path: z.string().min(1).max(MAX_PATH_LENGTH),
});

/** One level of a team's files in a folder, for the files page when the reader opens the folder. */
export async function GET(request: Request) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const params = new URL(request.url).searchParams;
  const query = querySchema.safeParse({
    team: params.get("team"),
    path: params.get("path"),
  });
  if (!query.success) return json({ error: "invalid_request" }, 400);
  return json(
    await loadFileFolder(getFundDb(), {
      team: query.data.team,
      folder: query.data.path,
    }),
  );
}
