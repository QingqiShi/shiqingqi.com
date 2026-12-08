import { readFileSync } from "node:fs";
import {
  reportLanguageFromEnv,
  sayIn,
  type ReportLanguage,
} from "#src/fund/journal/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { ClaudeTokenMissing, readClaudeToken } from "./agent-env.ts";
import { AgentSessions } from "./agent-sessions.ts";
import {
  findTranscript,
  userTraces,
  withoutUserTraces,
} from "./audit-transcript.ts";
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
  PlatformRefusal,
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
import { AccountSettingsError, seedAgentConfig } from "./seed-agent-config.ts";
import { takeRunLock } from "./take-run-lock.ts";
import { makeTeamFolders, type TeamFolders } from "./team-folders.ts";
import { writeSkillPlugin } from "./team-skills.ts";
import { Team, type SeatTool } from "./team.ts";
import { TranscriptReporter } from "./transcript-reporter.ts";
import { UsageReport } from "./usage-report.ts";

/** How long one part of a transcript may take to reach the site: a part is up to a megabyte. */
const TRANSCRIPT_LIMIT_MS = 30_000;

export interface MeetingCliOptions {
  values: {
    seat?: string;
    prompt?: string;
    "base-url"?: string;
    /** `live` for the user's choice of stronger models; Haiku for every seat without it. */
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
 * folders, research source and web tools. A run that fails before a
 * session begins or carries on tells the platform why, so that the Desk
 * shows it.
 */
export async function runMeetingCli({
  values,
  env,
  folders,
  research,
  web,
  dryRun = false,
  clock,
  log,
}: MeetingCliOptions): Promise<void> {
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
  let solo: { seatId: string; prompt: string } | undefined;
  if (values.seat !== undefined) {
    if (values.prompt === undefined) {
      throw new Error("--seat needs --prompt with what to ask the seat.");
    }
    solo = { seatId: values.seat, prompt: values.prompt };
  }
  const plan = modelPlan(values.models);
  const usage = new UsageReport();
  const operations = new OperationsLog();
  const roster = new Roster();
  const pm = roster.chair();
  const language = reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE);
  const secret =
    values["secret-file"] === undefined
      ? runnerSecret(env)
      : readFileSync(values["secret-file"], "utf8").trim();
  const secrets = [secret, env.FUND_SEC_USER_AGENT].filter(
    (value): value is string => value !== undefined && value !== "",
  );
  const platform = new PlatformClient(
    values["base-url"] ?? localBaseUrl(),
    secret,
    { log, clock },
  );
  const lock = takeRunLock(folders.root);
  if (lock === null || !lock.isMine()) {
    log(
      `Another run of the team is at work in ${folders.root}: this one did not start.`,
    );
    return;
  }
  process.once("exit", lock.release);
  try {
    await runWith();
  } catch (error) {
    if (!dryRun && platform.meetingId === undefined) {
      await reportStartFailure({
        platform,
        seatId: pm.id,
        error,
        secrets,
        language,
      });
    }
    throw error;
  } finally {
    process.off("exit", lock.release);
    lock.release();
  }

  async function runWith(): Promise<void> {
    const claudeToken = readClaudeToken();
    secrets.push(claudeToken);
    makeTeamFolders(
      folders,
      FIXED_SEATS.map((seat) => seat.id),
    );
    writeSkillPlugin(folders.agentHome);
    seedAgentConfig(folders.agentHome);
    const user = userTraces(secrets);
    const transcripts = new TranscriptReporter({
      send: (seatId, chunk) =>
        platform.once("report_transcript", chunk, seatId, TRANSCRIPT_LIMIT_MS),
      fileOf: (agentSessionId) =>
        findTranscript(folders.agentHome, agentSessionId),
      clean: (text) => withoutUserTraces(text, user),
      log,
    });
    try {
      await runSession(user, transcripts, claudeToken);
    } finally {
      await transcripts.close();
    }
  }

  async function runSession(
    user: ReturnType<typeof userTraces>,
    transcripts: TranscriptReporter,
    claudeToken: string,
  ): Promise<void> {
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
        user,
        usage,
        operations,
        log,
        transcripts,
        claudeToken,
      }),
      language,
      operations,
      log,
      web,
    });
    const deps = {
      language,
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
        { platform, records, operations, log, language },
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
      if (solo !== undefined) {
        const { seatId, prompt } = solo;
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
            { platform, records, operations, log, language },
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
}

const REASON_LENGTH = 1000;

/** Why no session came of a run, in the report language, with no trace of the user. */
export function startFailureReason(
  error: unknown,
  secrets: readonly string[],
  language: ReportLanguage,
): string {
  const say = sayIn(language);
  if (error instanceof AccountSettingsError) {
    return say(
      "The subscription login's account settings cannot be read or lack a field the runner needs. Sign in to Claude Code again, then rerun.",
      "读不到订阅登录的账户设置，或其中缺少运行所需的字段。请重新登录 Claude Code，然后再运行。",
    );
  }
  if (error instanceof ClaudeTokenMissing) {
    return say(
      "The team signs in only with a subscription token, and none is saved. Run `claude setup-token` and save the token it prints in ~/.config/paper-fund/claude-oauth-token, then rerun.",
      "团队只用订阅令牌登录，但没有保存令牌。请运行 `claude setup-token`，把它给出的令牌存进 ~/.config/paper-fund/claude-oauth-token，然后再运行。",
    );
  }
  if (error instanceof PlatformRefusal && error.tool === "open_meeting") {
    const answer = `${String(error.status)}${error.code === undefined ? "" : ` ${error.code}`}`;
    return say(
      `The platform refused to begin a session (${answer}).`,
      `平台拒绝开始工作（${answer}）。`,
    );
  }
  const text = error instanceof Error ? error.message : String(error);
  let user;
  try {
    user = userTraces(secrets);
  } catch {
    user = userTraces(secrets, () => []);
  }
  return say(
    "The run failed before a session began: ",
    "工作开始前运行就失败了：",
  ).concat(withoutUserTraces(text, user).slice(0, REASON_LENGTH));
}

async function reportStartFailure({
  platform,
  seatId,
  error,
  secrets,
  language,
}: {
  platform: PlatformClient;
  seatId: string;
  error: unknown;
  secrets: readonly string[];
  language: ReportLanguage;
}): Promise<void> {
  const reason = startFailureReason(error, secrets, language);
  // The run ends here: a wait for the platform would keep it from ending.
  platform.stopWaiting();
  try {
    await platform.call("report_start_failure", { reason }, seatId);
  } catch {
    // The platform may be what failed; nothing can tell it then.
  }
}
