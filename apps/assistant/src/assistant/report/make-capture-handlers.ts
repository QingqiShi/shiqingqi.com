import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AssistantSession } from "#src/assistant/auth/types.ts";
import type { AssistantDb, UserScope } from "#src/assistant/db/types.ts";
import {
  assistantJson,
  assistantNoContent,
} from "#src/assistant/http/assistant-json.ts";
import {
  guardRequest,
  type RequestGuardDependencies,
} from "#src/assistant/http/guard-request.ts";
import { readLimitedText } from "#src/assistant/http/read-limited-text.ts";
import { parseTodoDate } from "#src/assistant/report-page/parse-todo-date.ts";
import { captureLimits, captureTokenStore } from "./capture-token-store.ts";
import { localClock } from "./due-report-date.ts";
import { oneLineText } from "./one-line-text.ts";
import { readReportSettings } from "./read-report-settings.ts";
import { todoLimits } from "./todo-limits.ts";
import { userTodos } from "./user-todos.ts";

const captureBody = z.strictObject({
  text: z
    .string()
    .transform(oneLineText)
    .pipe(z.string().min(1).max(todoLimits.titleChars)),
});

const BEARER = /^Bearer (\S+)$/i;

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function makeCaptureHandlers(
  deps: RequestGuardDependencies & {
    /** The database as the owner of the tables. A token finds its user through it, and the capture then runs as that user. */
    getDb: () => AssistantDb;
    /** The scope of the user of the session. */
    userScope: (session: AssistantSession) => UserScope;
    now: () => Date;
  },
) {
  return {
    /**
     * Adds a to-do for the user of the bearer token. The token is the only way
     * in and it can do nothing else: there is no session, and the answer holds
     * only the new to-do. The token must never reach a log.
     */
    capture: async (request: Request): Promise<Response> => {
      if (!deps.isConfigured()) {
        return assistantJson({ error: "not-configured" }, { status: 503 });
      }
      const db = deps.getDb();
      const now = deps.now();
      const token = BEARER.exec(
        request.headers.get("Authorization") ?? "",
      )?.[1];
      const use = token
        ? await captureTokenStore.spend(db, token, now)
        : { kind: "denied" as const };
      if (use.kind === "denied") {
        return assistantJson(
          { error: "unauthorised" },
          { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
        );
      }
      if (use.kind === "limited") {
        return assistantJson(
          { error: "rate-limited" },
          {
            status: 429,
            headers: { "Retry-After": String(use.retryAfterSeconds) },
          },
        );
      }

      const text = await readLimitedText(request.body, captureLimits.bodyBytes);
      if (text === null) {
        return assistantJson({ error: "too-large" }, { status: 413 });
      }
      const body = captureBody.safeParse(readJson(text));
      if (!body.success) {
        return assistantJson({ error: "invalid-body" }, { status: 400 });
      }

      const { scope } = use;
      const { timeZone } = await readReportSettings(scope);
      const { title, dueDate } = parseTodoDate(
        body.data.text,
        localClock(now, timeZone).date,
      );
      const id = randomUUID();
      await userTodos.add(
        scope,
        { id, title, detail: null, dueDate, startDate: null },
        now,
      );
      return assistantJson({ id, title, dueDate }, { status: 201 });
    },

    /** Makes a token and answers with it, the one time that it is shown. */
    createToken: async (request: Request): Promise<Response> => {
      const session = await guardRequest(deps, request, { write: true });
      if (session instanceof Response) return session;
      const created = await captureTokenStore.create(
        deps.userScope(session),
        deps.now(),
      );
      return assistantJson(created, { status: 201 });
    },

    revokeToken: async (request: Request, id: string): Promise<Response> => {
      const session = await guardRequest(deps, request, { write: true });
      if (session instanceof Response) return session;
      const revoked =
        z.uuid().safeParse(id).success &&
        (await captureTokenStore.revoke(deps.userScope(session), id));
      return revoked
        ? assistantNoContent()
        : assistantJson({ error: "not-found" }, { status: 404 });
    },
  };
}
