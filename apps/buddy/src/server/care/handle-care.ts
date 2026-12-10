import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { z } from "zod";
import { MAX_CARE_PRESSES } from "#src/pet/max-care-presses.ts";
import { ownPublicId } from "../account/own-account.ts";
import { readSession } from "../auth/read-session.ts";
import type { BuddyDb } from "../db/types.ts";
import { slowDown, withinRateLimit } from "../http/within-rate-limit.ts";
import { PUBLIC_ID_PATTERN } from "../public-id-pattern.ts";
import { buddyKeys } from "../store/buddy-keys.ts";
import type { BuddyKv } from "../store/types.ts";

/** Requests that one IP may send for one page in a window. */
export const CARE_RATE_LIMIT = { limit: 30, windowSeconds: 10 * 60 };

const pressesSchema = z.int().min(0).max(MAX_CARE_PRESSES);
const careBody = z
  .union([
    z.strictObject({ watered: pressesSchema, patted: pressesSchema }),
    z
      .strictObject({ fed: pressesSchema, patted: pressesSchema })
      .transform(({ fed, patted }) => ({ watered: fed, patted })),
  ])
  .refine((body) => body.watered + body.patted > 0);

interface CareDeps {
  kv: BuddyKv;
  /** Null when the app has no database: then only a public page counts. */
  getDb: () => BuddyDb | null;
  now: () => Date;
  clientIp: (request: Request) => string;
}

const noStore = { "Cache-Control": "no-store" };

const notFound = () =>
  Response.json({ error: "not found" }, { status: 404, headers: noStore });

/**
 * The session of the request, when it belongs to the account that `publicId`
 * names, with the renewed cookie that the reply must send.
 */
async function ownerSession(
  deps: CareDeps,
  request: Request,
  publicId: string,
) {
  const db = deps.getDb();
  if (!db) return null;
  const signedIn = await readSession(db, request, deps.now());
  if (!signedIn) return null;
  return (await ownPublicId(db, signedIn.session.userId)) === publicId
    ? signedIn
    : null;
}

/**
 * `POST /api/v1/u/[publicId]/care`: a page's batch of waterings and pats. It
 * counts only on a page the caller may see: a public page, or a private one
 * when the caller has its owner's session. For any other public id it answers
 * as the read API answers a public id that no account has. Only a request with
 * a session cookie on a private page reads Postgres. Such a request counts by
 * the cookie, so it must come from this origin.
 */
export async function handleCare(
  request: Request,
  publicId: string,
  deps: CareDeps,
): Promise<Response> {
  if (!PUBLIC_ID_PATTERN.test(publicId)) return notFound();
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    raw = undefined;
  }
  const body = careBody.safeParse(raw);
  if (!body.success) {
    return Response.json(
      { error: "invalid body" },
      { status: 400, headers: noStore },
    );
  }
  const isPublic =
    (await deps.kv.get(buddyKeys.publicAccount(publicId))) !== null;
  let setCookie: string | null = null;
  if (!isPublic) {
    const owner = await ownerSession(deps, request, publicId);
    if (!owner) return notFound();
    if (!isSameOrigin(request)) {
      return Response.json(
        { error: "forbidden_origin" },
        { status: 403, headers: noStore },
      );
    }
    setCookie = owner.setCookie;
  }
  if (
    !(await withinRateLimit(
      deps.kv,
      `care:${publicId}:${deps.clientIp(request)}`,
      CARE_RATE_LIMIT,
    ))
  ) {
    return slowDown(CARE_RATE_LIMIT.windowSeconds);
  }
  await deps.kv.incrementBy([
    [buddyKeys.careWatered(publicId), body.data.watered],
    [buddyKeys.carePatted(publicId), body.data.patted],
  ]);
  const headers = new Headers(noStore);
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(null, { status: 204, headers });
}
