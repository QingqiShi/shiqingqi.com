import { z } from "zod";
import { CASH_VIEW_ABOVE_PCT } from "#src/fund/runner/runner-tool-inputs.ts";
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

const checksSchema = z.object({
  idealPortfolio: z.boolean(),
  differencesResolved: z.boolean(),
  cash: z.object({
    pct: z.number().nullable(),
    asOfClose: z.string().nullable(),
    needsView: z.boolean(),
    viewCheckOn: z.string().nullable(),
  }),
});
export type SessionChecks = z.infer<typeof checksSchema>;

/** The line that tells the portfolio manager, when no one has work left, that the session has no ideal portfolio. */
export const NO_IDEAL_PORTFOLIO =
  "This session has no ideal portfolio yet: the portfolio you would build if the fund were all cash today. Write it from the cases with write_ideal_portfolio.";

/** What a team session must have before it ends. */
export type SessionCheck = "idealPortfolio" | "differences" | "cashView";

/**
 * The checks that fail, each with the line that tells the portfolio manager
 * what is missing. The differences are checked once there is an ideal
 * portfolio.
 */
export function failedChecks(
  checks: SessionChecks,
): { check: SessionCheck; line: string }[] {
  const { cash } = checks;
  return [
    ...(checks.idealPortfolio
      ? []
      : [
          {
            check: "idealPortfolio" as const,
            line: NO_IDEAL_PORTFOLIO,
          },
        ]),
    ...(checks.idealPortfolio && !checks.differencesResolved
      ? [
          {
            check: "differences" as const,
            line: "The differences between this session's ideal portfolio and the fund's are not settled yet. Settle each with an order, or with a reason and a date, in resolve_differences.",
          },
        ]
      : []),
    ...(cash.needsView && cash.viewCheckOn === null
      ? [
          {
            check: "cashView" as const,
            line: `Cash was ${String(cash.pct)}% of the net asset value${cash.asOfClose === null ? "" : ` at the close of ${cash.asOfClose}`}, above ${String(CASH_VIEW_ABOVE_PCT)}%, and no cash view has a check date from today on. Write one with write_cash_view: what you expect the market to do, and the date to check it.`,
          },
        ]
      : []),
  ];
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
 * approved nor vetoed. Then it checks what the session must have: an ideal
 * portfolio, its differences settled, and a current cash view when cash at
 * the latest close is above 10% of the net asset value (`failedChecks`). It
 * tells the portfolio manager once about each check that fails, and the
 * team session ends the next time no one has work left with nothing new to
 * tell, whether or not the checks pass. The minutes in
 * `files/minutes/<key>.md` are stored when the portfolio manager wrote
 * them; the runner writes no minutes itself. When the portfolio manager is
 * unavailable, it throws `PmUnavailableError` as soon as no agent is busy,
 * and the team session is interrupted, not ended. `unsolved` names each
 * agent that is unavailable at the end. Returns what the server answered.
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
  const reminded = new Set<SessionCheck>();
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
    const failed = failedChecks(
      checksSchema.parse(await server.must("session_checks", {}, pm.id)),
    );
    const untold = failed.filter(({ check }) => !reminded.has(check));
    if (untold.length === 0) {
      for (const { check } of failed) {
        log(`The team session ends without its ${check} check passing.`);
      }
      break;
    }
    for (const { check } of untold) reminded.add(check);
    log(
      `No one has work left; telling the portfolio manager: ${untold.map(({ check }) => check).join(", ")}.`,
    );
    agents.give(pm.id, untold.map(({ line }) => line).join("\n"));
  }
  const written = await readMinutes();
  const minutes = written ?? null;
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
