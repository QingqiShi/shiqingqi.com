import {
  authenticateSignedRead,
  type SignedReadDeps,
} from "../upload/authenticate-signed-read.ts";
import { withLegacyNames } from "../with-legacy-names.ts";
import { readPetState } from "./read-pet-state.ts";

const unauthorized = () =>
  Response.json({ error: "unauthorized" }, { status: 401 });

/**
 * `GET /api/v1/u/[publicId]/others`, signed by a connected Mac. It returns the
 * combined state of the account's other Macs, also for a private page, so that
 * the Mac can add its own fresh count to what the others uploaded. Like the
 * upload, it reads only Redis, and every auth failure gets the same 401.
 */
export async function handleOthersRead(
  request: Request,
  publicId: string,
  deps: SignedReadDeps,
): Promise<Response> {
  const read = await authenticateSignedRead(request, publicId, deps);
  if (!read) return unauthorized();
  const state = await readPetState(deps.kv, publicId, {
    includePrivate: true,
    excludeMac: read.mac,
  });
  if (!state) return unauthorized();
  return Response.json(withLegacyNames(state), {
    headers: { "Cache-Control": "no-store" },
  });
}
