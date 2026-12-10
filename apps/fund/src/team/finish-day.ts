import { z } from "zod";
import { type ReportLanguage, sayIn } from "#src/fund/trade-log/say-in.ts";
import type { TeamSessionDeps } from "./run-team-session.ts";
import { readTeamFiles } from "./sandboxed-folder.ts";
import { unsignedLine, unsignedOrders } from "./sign-off-request.ts";
import type { TeamFolders } from "./team-folders.ts";

const closedSchema = z
  .object({
    live: z.array(z.object({ symbol: z.string() }).loose()),
    waiting: z.array(z.object({ symbol: z.string() }).loose()),
    vetoed: z.array(z.object({ symbol: z.string() }).loose()),
    cancelled: z.array(z.object({ symbol: z.string() }).loose()),
  })
  .loose();

/**
 * Thrown when the portfolio manager cannot work and no one has work left.
 * The runner process then interrupts the team session instead of ending it,
 * so that a start by hand can resume it.
 */
export class PmUnavailableError extends Error {
  override name = "PmUnavailableError";
  readonly reason: string;

  constructor(reason: string) {
    super(`The portfolio manager could not work: ${reason}`);
    this.reason = reason;
  }
}

/** The note in the message log when the team session is interrupted because the portfolio manager could not work. */
export function pmUnavailableNote(
  reason: string,
  language: ReportLanguage,
): string {
  return sayIn(language)(
    `Work stopped because the portfolio manager could not work (${reason}).`,
    `基金经理无法工作（${reason}），工作停了下来。`,
  );
}

/**
 * The reminder to the portfolio manager, sent once per team session when no
 * one has work left and there are no minutes. `files` is the team's folder.
 */
export function wrapUpLine(files: string, key: string): string {
  return `No one has work left. If this session's work is done, file its minutes at ${files}/minutes/${key}.md.`;
}

/**
 * The minutes the PM wrote in `files/minutes/<key>.md`, read through the
 * sandbox. Undefined when the file is missing or blank, or has a NUL
 * character, which the server denies.
 */
export async function writtenMinutes(
  folders: TeamFolders,
  key: string,
): Promise<string | undefined> {
  const file = `minutes/${key}.md`;
  const bytes = (await readTeamFiles(folders, [file])).get(file);
  const text = bytes?.toString("utf8").trim();
  return text === undefined || text === "" || text.includes("\u0000")
    ? undefined
    : text;
}

/**
 * Runs from the portfolio manager's start to the end of the team session.
 * Until no one has work left, the runner only reacts. Then it tells the
 * portfolio manager, once for each order that the risk officer has neither
 * approved nor vetoed. Otherwise the team session ends with the minutes in
 * `files/minutes/<key>.md`. When there are no minutes, the runner reminds the
 * portfolio manager once. The next time no one has work left, the team
 * session ends with the minutes file, or with no minutes: the runner writes
 * no minutes itself. When the portfolio manager is unavailable, it throws
 * `PmUnavailableError` as soon as no agent is busy, and the team session is
 * interrupted, not ended. `unsolved` names each agent that is unavailable at
 * the end. Returns what the server answered.
 */
export async function finishDay(
  deps: Pick<
    TeamSessionDeps,
    "agents" | "server" | "folders" | "roster" | "usage" | "log"
  > & {
    /** The team session's minutes, undefined when the file is missing, blank or not text. When not given, the minutes are read through the sandbox. */
    readMinutes?: () => Promise<string | undefined>;
  },
  key: string,
): Promise<z.infer<typeof closedSchema>> {
  const { agents, server, folders, roster, usage, log } = deps;
  const readMinutes = deps.readMinutes ?? (() => writtenMinutes(folders, key));
  const pm = roster.pm();
  const pmUnavailable = () =>
    agents.unsolved().find(({ agentId }) => agentId === pm.id);
  const told = new Set<string>();
  let reminded = false;
  let minutes: string | null;
  for (;;) {
    await agents.settle();
    const unavailable = pmUnavailable();
    if (unavailable !== undefined) {
      log(
        "The portfolio manager is unavailable: the team session is interrupted.",
      );
      throw new PmUnavailableError(unavailable.reason);
    }
    const unsigned = (await unsignedOrders(server, pm.id)).filter(
      (order) => !told.has(order.id),
    );
    if (unsigned.length > 0) {
      for (const order of unsigned) told.add(order.id);
      agents.give(pm.id, unsignedLine(unsigned));
      continue;
    }
    const written = await readMinutes();
    if (written !== undefined || reminded) {
      if (written === undefined) {
        log(
          `files/minutes/${key}.md is absent, empty or not text: the team session ends with no minutes.`,
        );
      }
      minutes = written ?? null;
      break;
    }
    log("No one has work left and there are no minutes yet.");
    reminded = true;
    agents.give(pm.id, wrapUpLine(folders.files, key));
  }
  log(
    `Turns that only heard speech in this runner process: ${String(agents.hearingTurns)}.`,
  );
  const unsolved = agents.unsolved().map(({ agentId, reason }) => ({
    agentId,
    reason,
  }));
  for (const { agentId, reason } of unsolved) {
    log(`Still unavailable at the end: ${agentId} (${reason}).`);
  }
  return closedSchema.parse(
    await server.must(
      "close_team_session",
      { minutes, usage: usage.summary(), unsolved },
      pm.id,
    ),
  );
}
