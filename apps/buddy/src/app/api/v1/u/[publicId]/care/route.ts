import { requireAuthSecret } from "#src/server/auth/get-auth-secret.ts";
import { handleCareRead } from "#src/server/care/handle-care-read.ts";
import { handleCare } from "#src/server/care/handle-care.ts";
import { getBuddyDb } from "#src/server/db/get-buddy-db.ts";
import { clientIp } from "#src/server/http/client-ip.ts";
import { getBuddyBackend } from "#src/server/store/get-buddy-backend.ts";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/v1/u/[publicId]/care">,
) {
  const { publicId } = await params;
  return handleCare(request, publicId, {
    kv: getBuddyBackend().kv,
    getDb: getBuddyDb,
    now: () => new Date(),
    clientIp,
  });
}

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/u/[publicId]/care">,
) {
  const { publicId } = await params;
  return handleCareRead(request, publicId, {
    kv: getBuddyBackend().kv,
    secret: requireAuthSecret(),
    now: Date.now,
  });
}
