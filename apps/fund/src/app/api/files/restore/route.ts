import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { restoreFileVersion } from "#src/fund/files/restore-file-version.ts";
import { PlatformError } from "#src/fund/platform-error.ts";

const bodySchema = z.object({
  path: z.string().min(1).max(1000),
  version: z.number().int().positive(),
});

/** The owner puts an earlier version of a team file back. */
export const POST = signedInRoute(bodySchema, async ({ path, version }) => {
  try {
    await restoreFileVersion(getFundDb(), { path, version });
  } catch (error) {
    if (error instanceof PlatformError) {
      return json({ error: error.code }, error.status);
    }
    throw error;
  }
  return json({ ok: true });
});
