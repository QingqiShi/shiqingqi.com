import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { DeskError } from "../desk/desk-error.ts";
import { teamSessions, agents } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError } from "../server-error.ts";
import type { WaitingStarts } from "../team-start/waiting-starts.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { RUNNER_HEADERS } from "./runner-headers.ts";
import { runnerRequests } from "./runner-requests-schema.ts";
import type { RunnerToolName } from "./runner-tool-inputs.ts";
import { RUNNER_TOOLS } from "./runner-tools.ts";
import type { RunnerTool, ToolChange } from "./tool.ts";

export interface RunnerDeps {
  /** `FUND_RUNNER_SECRET`; without it the interface answers 503 and does nothing. */
  secret: string | undefined;
  db: () => FundDb;
  provider: () => MarketProvider;
  /** The fund's blob store, for transcripts. When omitted, the server has none. */
  blobs?: () => BlobStore | null;
  /** The copy in Redis that the poll of the Mac's listener reads. When omitted, the server keeps none. */
  waitingStarts?: () => WaitingStarts | null;
  now?: () => Date;
}

interface Answer {
  status: number;
  /** The JSON text of the body. */
  body: string;
}

function answer(body: unknown, status = 200): Answer {
  return { status, body: JSON.stringify(body) };
}

function respond({ status, body }: Answer): Response {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    },
  });
}

function denied(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): Answer {
  return answer({ error: { code, message, ...details } }, status);
}

function errorAnswer(error: unknown): Answer {
  if (error instanceof ServerError) {
    return denied(error.status, error.code, error.message, error.details);
  }
  if (error instanceof DeskError) {
    return denied(error.status, "denied", error.message);
  }
  console.error("Runner tool failed:", error);
  return denied(
    500,
    "internal",
    "Something went wrong on the server while it ran this call. The change may or may not have been made, so check before you try again.",
  );
}

function hasTool(name: string): name is RunnerToolName {
  return Object.hasOwn(RUNNER_TOOLS, name);
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") return {};
  try {
    const body: unknown = JSON.parse(text);
    return body;
  } catch {
    throw new ServerError(
      400,
      "invalid_json",
      "The body is not valid JSON. Send the tool's input as a JSON object.",
    );
  }
}

async function loadTeamSession(db: FundDb, header: string | null) {
  if (header === null || header === "") return null;
  if (!z.uuid().safeParse(header).success) {
    throw new ServerError(
      400,
      "unknown_team_session",
      "The team session id of this call is not valid. Use the id that open_team_session returned.",
    );
  }
  const teamSession = (
    await db.select().from(teamSessions).where(eq(teamSessions.id, header))
  ).at(0);
  if (!teamSession) {
    throw new ServerError(
      404,
      "unknown_team_session",
      "There is no team session with the id of this call. Use the id that open_team_session returned.",
    );
  }
  return teamSession;
}

/** Validates the call and runs its fetch, then returns its change. */
async function prepareCall(
  request: Request,
  name: string,
  runnerTool: RunnerTool,
  deps: RunnerDeps,
): Promise<ToolChange> {
  const agentId = request.headers.get(RUNNER_HEADERS.agent)?.trim() ?? "";
  if (agentId === "") {
    throw new ServerError(
      400,
      "no_agent",
      "The call does not say which agent makes it.",
    );
  }
  const run = runnerTool.prepare(await readBody(request));
  const db = deps.db();
  const agent = runnerTool.knownAgent
    ? (await db.select().from(agents).where(eq(agents.id, agentId))).at(0)
    : undefined;
  if (runnerTool.knownAgent && !agent) {
    throw new ServerError(
      403,
      "unknown_agent",
      `There is no agent ${agentId} in the roster. The roster is set when a team session opens.`,
    );
  }
  const teamSession = await loadTeamSession(
    db,
    request.headers.get(RUNNER_HEADERS.teamSession),
  );
  if (runnerTool.teamSession === "required" && !teamSession) {
    throw new ServerError(
      400,
      "no_team_session",
      `${name} works only inside a team session, and this call names none. Open the team session first.`,
    );
  }
  const now = deps.now?.() ?? new Date();
  return run({
    db,
    agentId,
    agent: agent ?? null,
    teamSession,
    provider: deps.provider,
    blobs: deps.blobs ?? (() => null),
    waitingStarts: deps.waitingStarts ?? (() => null),
    now,
    today: exchangeDate(now, MARKET_TIME_ZONE),
  });
}

async function answerOf(work: () => Promise<unknown>): Promise<Answer> {
  try {
    return answer((await work()) ?? {});
  } catch (error) {
    return errorAnswer(error);
  }
}

/** How long a resend waits for the first send to finish, when that send is still running. */
const WAIT_FOR_FIRST_SEND_MS = 10_000;
const POLL_MS = 200;
/** A claim that still has no answer after this long belongs to a call that died. */
const DEAD_CLAIM_MS = 2 * 60_000;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stillRunning(): Answer {
  return denied(
    503,
    "still_running",
    "The same call is still running. Send it again in a moment, with the same request id.",
  );
}

/** Carries the answer of a server error out of the transaction. The server error rolls the change back, and the server stores no answer for it. */
class UnkeptAnswer extends Error {
  readonly answer: Answer;

  constructor(answer: Answer) {
    super("The runner call failed with a server error.");
    this.answer = answer;
  }
}

/**
 * Runs the call that holds the claim. The change and its answer are
 * committed in one transaction, which locks the claim's row. So a resend
 * never finds the change without its answer, and a send that took over the
 * claim waits for the transaction. A server error rolls the change back and
 * frees the claim.
 */
async function runClaimed(
  db: FundDb,
  requestId: string,
  prepare: () => Promise<ToolChange>,
): Promise<Answer> {
  let change: ToolChange;
  try {
    change = await prepare();
  } catch (error) {
    change = () => {
      throw error;
    };
  }
  try {
    return await runTransaction(db, async (tx) => {
      const claim = (
        await tx
          .select({ status: runnerRequests.status, body: runnerRequests.body })
          .from(runnerRequests)
          .where(eq(runnerRequests.id, requestId))
          .for("update")
      ).at(0);
      if (claim === undefined) return stillRunning();
      if (claim.status !== null && claim.body !== null) {
        return { status: claim.status, body: claim.body };
      }
      const result = await answerOf(() => runTransaction(tx, change));
      if (result.status >= 500) throw new UnkeptAnswer(result);
      await tx
        .update(runnerRequests)
        .set({ status: result.status, body: result.body })
        .where(eq(runnerRequests.id, requestId));
      return result;
    });
  } catch (error) {
    await db
      .delete(runnerRequests)
      .where(
        and(eq(runnerRequests.id, requestId), isNull(runnerRequests.status)),
      );
    if (error instanceof UnkeptAnswer) return error.answer;
    throw error;
  }
}

/**
 * Runs a call that changes something once for each request id. The call
 * claims the id first. A resend gets the stored answer. When the first send
 * is still running, the resend waits a short time for it, then answers 503
 * so that the runner sends the call again. A resend takes over a claim that
 * still has no answer after `DEAD_CLAIM_MS`.
 */
async function runOnce(
  db: FundDb,
  requestId: string,
  name: string,
  prepare: () => Promise<ToolChange>,
): Promise<Answer> {
  if (!z.uuid().safeParse(requestId).success) {
    return denied(
      400,
      "invalid_request_id",
      "The request id of this call is not valid: send one UUID for each call.",
    );
  }
  const started = Date.now();
  for (;;) {
    const claimed = await db
      .insert(runnerRequests)
      .values({ id: requestId, tool: name, claimedAt: new Date() })
      .onConflictDoNothing()
      .returning({ id: runnerRequests.id });
    if (claimed.length > 0) return runClaimed(db, requestId, prepare);
    const stored = (
      await db
        .select()
        .from(runnerRequests)
        .where(eq(runnerRequests.id, requestId))
    ).at(0);
    if (stored === undefined) continue;
    if (stored.tool !== name) {
      return denied(
        409,
        "request_id_reused",
        `The request id of this call was already used for ${stored.tool}. Send a new UUID for each call.`,
      );
    }
    if (stored.status !== null && stored.body !== null) {
      return { status: stored.status, body: stored.body };
    }
    const takenOver = await db
      .update(runnerRequests)
      .set({ claimedAt: new Date() })
      .where(
        and(
          eq(runnerRequests.id, requestId),
          isNull(runnerRequests.status),
          lt(runnerRequests.claimedAt, new Date(Date.now() - DEAD_CLAIM_MS)),
        ),
      )
      .returning({ id: runnerRequests.id });
    if (takenOver.length > 0) return runClaimed(db, requestId, prepare);
    if (Date.now() - started >= WAIT_FOR_FIRST_SEND_MS) return stillRunning();
    await pause(POLL_MS);
  }
}

/**
 * The runner's one HTTP interface: `POST /api/runner/<tool>`, with the
 * tool's input as the JSON body. The bearer secret authenticates the runner.
 * The `x-fund-agent` and `x-fund-team-session` headers say which agent calls
 * and in which team session, so the tool's input cannot claim to be another
 * agent. A call to a tool that changes something runs once for each
 * `x-fund-request-id`: a resend with the same id gets the answer of the
 * first send (`runOnce`). A read tool simply runs again.
 */
export async function handleRunnerRequest(
  request: Request,
  name: string,
  deps: RunnerDeps,
): Promise<Response> {
  if (!deps.secret) {
    return respond(
      denied(
        503,
        "not_configured",
        "The runner interface is not configured on this server.",
      ),
    );
  }
  const authorization = request.headers.get("Authorization") ?? "";
  if (!constantTimeEqual(authorization, `Bearer ${deps.secret}`)) {
    return respond(
      denied(401, "unauthorized", "The runner secret is wrong or missing."),
    );
  }
  if (!hasTool(name)) {
    return respond(
      denied(
        404,
        "unknown_tool",
        `There is no tool ${name}. The tools are: ${Object.keys(RUNNER_TOOLS).join(", ")}.`,
      ),
    );
  }
  const runnerTool = RUNNER_TOOLS[name];
  const header = request.headers.get(RUNNER_HEADERS.request)?.trim() ?? "";
  const requestId = header === "" ? null : header;
  const prepare = () => prepareCall(request, name, runnerTool, deps);
  try {
    return respond(
      requestId === null || runnerTool.reads
        ? await answerOf(async () => (await prepare())(deps.db()))
        : await runOnce(deps.db(), requestId, name, prepare),
    );
  } catch (error) {
    return respond(errorAnswer(error));
  }
}
