import {
  authenticateSignedRead,
  type SignedReadDeps,
} from "../upload/authenticate-signed-read.ts";
import { legacyCareCounts } from "../with-legacy-names.ts";
import { careKeys, countersOf } from "./care-keys.ts";

/**
 * `GET /api/v1/u/[publicId]/care` (`/visitors` too, for the Mac app that predates it), signed by a connected Mac as the others
 * read is: how often the page's viewers watered and patted the pet. One MGET
 * reads the Mac's key and both counts, and every auth failure, also for a
 * private or unknown public id, gets the same 401.
 */
export async function handleCareRead(
  request: Request,
  publicId: string,
  deps: SignedReadDeps,
): Promise<Response> {
  const read = await authenticateSignedRead(
    request,
    publicId,
    deps,
    careKeys(publicId),
  );
  if (!read) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const pageCare = countersOf(read.values);
  return Response.json(
    { pageCare, visitors: legacyCareCounts(pageCare) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
