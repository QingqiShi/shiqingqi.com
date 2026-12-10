import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { z } from "zod";
import { ownPublicId } from "../account/own-account.ts";
import { readSession } from "../auth/read-session.ts";
import type { BuddyDb } from "../db/types.ts";
import { macStore } from "./mac-store.ts";
import type { MacRegistry } from "./make-mac-registry.ts";

interface MacHandlerDeps {
  getDb: () => BuddyDb | null;
  registry: Pick<MacRegistry, "remove">;
  now: () => Date;
}

const removeBody = z.strictObject({ macId: z.string().max(64) });

function json(body: unknown, status = 200, setCookie?: string | null) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return Response.json(body, { status, headers });
}

export function makeMacHandlers(deps: MacHandlerDeps) {
  return {
    async remove(request: Request): Promise<Response> {
      if (!isSameOrigin(request))
        return json({ error: "forbidden_origin" }, 403);
      const db = deps.getDb();
      if (!db) return json({ error: "not_configured" }, 503);
      const signedIn = await readSession(db, request, deps.now());
      if (!signedIn) return json({ error: "unauthorized" }, 401);
      const reply = (body: unknown, status = 200) =>
        json(body, status, signedIn.setCookie);

      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return reply({ error: "invalid_body" }, 400);
      }
      const body = removeBody.safeParse(raw);
      if (!body.success) return reply({ error: "invalid_body" }, 400);
      const { userId } = signedIn.session;
      const { macId } = body.data;
      const owned = await macStore.revoke(db, {
        userId,
        macId,
        now: deps.now(),
      });
      const publicId = owned ? await ownPublicId(db, userId) : null;
      if (publicId === null) return reply({ error: "not_found" }, 404);
      await deps.registry.remove({ macId, publicId });
      return reply({ ok: true });
    },
  };
}
