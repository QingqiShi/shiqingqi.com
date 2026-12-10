import { isSameOrigin } from "@tuja/server-auth/is-same-origin";
import { z } from "zod";
import type { OwnerPetState, PublicPetState } from "#src/pet/types.ts";
import { readSession } from "../auth/read-session.ts";
import type { BuddyDb } from "../db/types.ts";
import { macStore } from "../macs/mac-store.ts";
import type { MacRegistry } from "../macs/make-mac-registry.ts";
import { ownAccount, setOwnVisibility } from "./own-account.ts";

interface AccountHandlerDeps {
  getDb: () => BuddyDb | null;
  registry: Pick<MacRegistry, "setVisibility">;
  /** The owner's view of their pet, also when the page is private. */
  readOwnPetState: (publicId: string) => Promise<PublicPetState | null>;
  /** Runs after the page of `publicId` changed visibility, so that no cache keeps the old answer. */
  onVisibilityChanged: (publicId: string) => void;
  now: () => Date;
}

const visibilityBody = z.strictObject({ public: z.boolean() });

function json(body: unknown, status = 200, setCookie?: string | null) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return Response.json(body, { status, headers });
}

/** The signed-in owner's routes for their own page. */
export function makeAccountHandlers(deps: AccountHandlerDeps) {
  return {
    async setVisibility(request: Request): Promise<Response> {
      if (!isSameOrigin(request)) {
        return json({ error: "forbidden_origin" }, 403);
      }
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
      const body = visibilityBody.safeParse(raw);
      if (!body.success) return reply({ error: "invalid_body" }, 400);
      const { userId } = signedIn.session;
      let updated: { publicId: string; isPublic: boolean } | null;
      try {
        updated = await setOwnVisibility(db, {
          userId,
          isPublic: body.data.public,
          whileLocked: ({ publicId, isPublic }) =>
            deps.registry.setVisibility({ userId, publicId, isPublic }),
        });
      } catch {
        return reply({ error: "visibility_failed" }, 503);
      }
      if (!updated) return reply({ error: "unauthorized" }, 401);
      deps.onVisibilityChanged(updated.publicId);
      return reply({ public: updated.isPublic });
    },

    /**
     * The owner page's refresh: the public read API has no answer for a
     * private page, and before the first upload the page needs to know
     * whether a Mac is connected yet.
     */
    async ownPetState(request: Request): Promise<Response> {
      const db = deps.getDb();
      if (!db) return json({ error: "not_configured" }, 503);
      const signedIn = await readSession(db, request, deps.now());
      if (!signedIn) return json({ error: "unauthorized" }, 401);
      const { userId } = signedIn.session;
      const account = await ownAccount(db, userId);
      const [state, macs] = account
        ? await Promise.all([
            deps.readOwnPetState(account.publicId),
            macStore.list(db, userId),
          ])
        : [null, []];
      if (!state) return json({ error: "not_found" }, 404, signedIn.setCookie);
      const body: OwnerPetState = { ...state, connectedMacs: macs.length };
      return json(body, 200, signedIn.setCookie);
    },
  };
}
