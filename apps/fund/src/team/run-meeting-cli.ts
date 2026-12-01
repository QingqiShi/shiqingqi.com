import { readFileSync } from "node:fs";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isSession } from "#src/fund/market/is-session.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { AgentSessions } from "./agent-sessions.ts";
import { ownerTraces } from "./audit-transcript.ts";
import { KeptFolders } from "./kept-folders.ts";
import { modelPlan } from "./model-plans.ts";
import { OperationsLog } from "./operations-log.ts";
import { overStatus } from "./over-status.ts";
import {
  localBaseUrl,
  PlatformClient,
  runnerSecret,
} from "./platform-client.ts";
import { Records } from "./records.ts";
import { FIXED_SEATS, Roster } from "./roster.ts";
import {
  interruptMeeting,
  openMeeting,
  prepareFolders,
  runMeeting,
} from "./run-meeting.ts";
import { seedAgentConfig } from "./seed-agent-config.ts";
import { makeTeamFolders, type TeamFolders } from "./team-folders.ts";
import { Team, type SeatTool } from "./team.ts";
import { beforeLocalTime, tooLateFor } from "./too-late-for.ts";
import { updateUniverse } from "./update-universe.ts";
import { UsageReport } from "./usage-report.ts";

export interface MeetingCliOptions {
  values: {
    date?: string;
    seat?: string;
    prompt?: string;
    "base-url"?: string;
    /** `live` for the owner's choice of stronger models; Haiku for every seat without it. */
    models?: string;
    /** For a start that nobody watches: starts the day only when it is not over and the market has not opened. */
    "before-open"?: boolean;
    /** With `before-open`: no start before this time (`HH:MM`) of this computer's clock. */
    "not-before"?: string;
    /** A file that holds the runner secret, in place of the environment's. */
    "secret-file"?: string;
  };
  env: Partial<Record<string, string>>;
  folders: TeamFolders;
  research: SourceProvider;
  /** Tools in place of the agent process's own web tools. */
  web?: readonly SeatTool[];
  /** Sets everything up and stops before the first model call. */
  dryRun?: boolean;
  /** False for a made-up past, which must keep its own S&P 500 list. */
  fetchUniverse?: boolean;
  log: (line: string) => void;
}

/**
 * What `pnpm fund:meeting` does: the day of the date, or one turn of the
 * seat `values.seat` and no other.
 * On a date with no trading session it makes no call and ends. A scenario runs it with its own folders,
 * research source and web tools.
 */
export async function runMeetingCli({
  values,
  env,
  folders,
  research,
  web,
  dryRun = false,
  fetchUniverse = true,
  log,
}: MeetingCliOptions): Promise<void> {
  makeTeamFolders(
    folders,
    FIXED_SEATS.map((seat) => seat.id),
  );
  seedAgentConfig(folders.agentHome);
  const plan = modelPlan(values.models);
  const usage = new UsageReport();
  const date = values.date ?? exchangeDate(new Date(), "America/New_York");
  const operations = new OperationsLog(date);
  const roster = new Roster();
  const pm = roster.chair();
  const secret =
    values["secret-file"] === undefined
      ? runnerSecret(env)
      : readFileSync(values["secret-file"], "utf8").trim();
  const owner = ownerTraces(
    [secret, env.FUND_SEC_USER_AGENT].filter(
      (value): value is string => value !== undefined && value !== "",
    ),
  );
  const platform = new PlatformClient(
    values["base-url"] ?? localBaseUrl(),
    secret,
    { log },
  );
  const files = new KeptFolders(folders, platform, log);
  const records = new Records(platform, folders, pm.id, roster.nameOf, log);
  const team = new Team({
    folders,
    roster,
    platform,
    files,
    records,
    research,
    sessions: new AgentSessions({
      folders,
      plan,
      owner,
      usage,
      operations,
      log,
    }),
    language: reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE),
    operations,
    log,
    web,
  });
  const deps = {
    seats: team,
    platform,
    folders,
    files,
    records,
    roster,
    usage,
    operations,
    log,
  };

  if (dryRun) {
    log(`Dry run for the meeting of ${date}, in ${folders.root}.`);
    log(`Agent process tools: ${team.builtInTools().join(", ") || "none"}.`);
    log(
      "The analysts the team has are known only at the open; a dry run opens nothing.",
    );
    for (const seat of roster.seats) {
      log(`${seat.id}: allowed ${team.allowedTools(seat).join(", ")}`);
    }
    log("Stopped before the first model call.");
    return;
  }

  if (!isSession(date)) {
    log(`${date} is not a trading day: the team does not work.`);
    return;
  }
  if (values["before-open"]) {
    const notBefore = values["not-before"];
    if (notBefore !== undefined && beforeLocalTime(notBefore, new Date())) {
      log(`It is before ${notBefore} on this computer: nothing to start yet.`);
      return;
    }
    const over = await overStatus(platform, date, pm.id);
    if (over !== null) {
      log(`The day of ${date} is over (${over}): nothing to start.`);
      return;
    }
    const late = tooLateFor(date, new Date());
    if (late !== null) {
      log(
        `Too late to start the day of ${date}: ${late}. The team did not work.`,
      );
      return;
    }
  }
  log(
    `Models: ${(["pm", "risk", "analyst"] as const).map((role) => `${role} ${plan.models[role]}`).join(", ")}${plan.effort === undefined ? "" : `; effort ${plan.effort}`}.`,
  );

  const logUsage = () => {
    log("Usage of this run:");
    for (const line of usage.lines()) log(`  ${line}`);
  };
  const stop = () => {
    log("Stopped by the user: interrupting the meeting.");
    void interruptMeeting(
      { platform, records, operations, log },
      pm.id,
      new Error("stopped"),
    ).finally(() => {
      log("Turns that the stop cut off are not in the usage.");
      logUsage();
      process.exit(130);
    });
  };
  process.once("SIGINT", stop);

  try {
    if (values.seat !== undefined) {
      const seatId = values.seat;
      if (values.prompt === undefined) {
        throw new Error("--seat needs --prompt with what to ask the seat.");
      }
      if (fetchUniverse) await updateUniverse(platform, pm.id, log);
      await openMeeting({ platform, roster, log }, date);
      try {
        if (!roster.has(seatId)) {
          throw new Error(
            `There is no seat ${seatId} on the team. The seats are: ${roster.seats.map((seat) => seat.id).join(", ")}.`,
          );
        }
        await prepareFolders({
          platform,
          folders,
          files,
          records,
          roster,
          log,
        });
        await team.open();
        const said = await team.soloTurn(seatId, values.prompt);
        log(`${seatId} said:\n${said}`);
      } finally {
        await interruptMeeting(
          { platform, records, operations, log },
          pm.id,
          new Error("single seat run"),
        );
      }
    } else {
      if (fetchUniverse) await updateUniverse(platform, pm.id, log);
      await runMeeting(deps, date);
    }
  } finally {
    process.off("SIGINT", stop);
    logUsage();
  }
}
