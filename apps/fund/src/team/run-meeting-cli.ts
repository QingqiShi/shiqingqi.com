import { readFileSync } from "node:fs";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { AgentSessions } from "./agent-sessions.ts";
import { ownerTraces } from "./audit-transcript.ts";
import { KeptFolders } from "./kept-folders.ts";
import { modelPlan } from "./model-plans.ts";
import { OperationsLog } from "./operations-log.ts";
import {
  dailyStartInstant,
  outsideStartWindow,
} from "./outside-start-window.ts";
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
import { takeRunLock } from "./take-run-lock.ts";
import { makeTeamFolders, type TeamFolders } from "./team-folders.ts";
import { Team, type SeatTool } from "./team.ts";
import { updateUniverse } from "./update-universe.ts";
import { UsageReport } from "./usage-report.ts";

export interface MeetingCliOptions {
  values: {
    seat?: string;
    prompt?: string;
    "base-url"?: string;
    /** `live` for the owner's choice of stronger models; Haiku for every seat without it. */
    models?: string;
    /** The daily job started this run, for this time (`HH:MM`) of this computer's clock: it works only on a weekday from that time to two hours after it. */
    "scheduled-for"?: string;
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
  /** A dev tool's clock, which only a development server takes as now: a scenario's made-up day. */
  clock?: () => Date;
  log: (line: string) => void;
}

/**
 * What `pnpm fund:meeting` does: one session (`runMeeting`), or one turn of
 * the seat `values.seat` and no other.
 * A run by hand works at any time. A run that the daily job started ends
 * before it touches a folder or the platform when it is not one of the
 * job's starts. One run at a time works in a team folder: a start while a
 * run is alive there ends at once. A scenario runs it with its own
 * folders, research source and web tools.
 */
export async function runMeetingCli(options: MeetingCliOptions): Promise<void> {
  const { values, folders, log } = options;
  const scheduledFor = values["scheduled-for"];
  let dailyStartAt: Date | undefined;
  if (scheduledFor !== undefined) {
    const now = new Date();
    const outside = outsideStartWindow(scheduledFor, now);
    if (outside !== null) {
      log(`Not a start of the daily job: ${outside}. The team did not work.`);
      return;
    }
    dailyStartAt = dailyStartInstant(scheduledFor, now);
  }
  const lock = takeRunLock(folders.root);
  if (lock === null || !lock.isMine()) {
    log(
      `Another run of the team is at work in ${folders.root}: this one did not start.`,
    );
    return;
  }
  process.once("exit", lock.release);
  try {
    await runTeam(options, dailyStartAt);
  } finally {
    process.off("exit", lock.release);
    lock.release();
  }
}

async function runTeam(
  {
    values,
    env,
    folders,
    research,
    web,
    dryRun = false,
    fetchUniverse = true,
    clock,
    log,
  }: MeetingCliOptions,
  dailyStartAt: Date | undefined,
): Promise<void> {
  makeTeamFolders(
    folders,
    FIXED_SEATS.map((seat) => seat.id),
  );
  seedAgentConfig(folders.agentHome);
  const plan = modelPlan(values.models);
  const usage = new UsageReport();
  const operations = new OperationsLog();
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
    { log, clock },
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
    log(`Dry run of a session, in ${folders.root}.`);
    log(`Agent process tools: ${team.builtInTools().join(", ") || "none"}.`);
    log(
      "The analysts the team has are known only at the start; a dry run starts nothing.",
    );
    for (const seat of roster.seats) {
      log(`${seat.id}: allowed ${team.allowedTools(seat).join(", ")}`);
    }
    log("Stopped before the first model call.");
    return;
  }

  if (values.seat !== undefined && values.prompt === undefined) {
    throw new Error("--seat needs --prompt with what to ask the seat.");
  }
  const opened = await openMeeting(
    { platform, roster, operations, log },
    dailyStartAt,
  );
  if (opened === null) return;

  log(
    `Models: ${(["pm", "risk", "analyst"] as const).map((role) => `${role} ${plan.models[role]}`).join(", ")}${plan.effort === undefined ? "" : `; effort ${plan.effort}`}.`,
  );

  const logUsage = () => {
    log("Usage of this run:");
    for (const line of usage.lines()) log(`  ${line}`);
  };
  const stop = () => {
    log("Stopped by the user: interrupting the session.");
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
    if (fetchUniverse) await updateUniverse(platform, pm.id, log);
    if (values.seat !== undefined) {
      const seatId = values.seat;
      const prompt = values.prompt ?? "";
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
        const said = await team.soloTurn(seatId, prompt);
        log(`${seatId} said:\n${said}`);
      } finally {
        await interruptMeeting(
          { platform, records, operations, log },
          pm.id,
          new Error("single seat run"),
        );
      }
    } else {
      await runMeeting(deps, { opened });
    }
  } finally {
    process.off("SIGINT", stop);
    logUsage();
  }
}
