import { readFileSync } from "node:fs";
import {
  reportLanguageFromEnv,
  sayIn,
  type ReportLanguage,
} from "#src/fund/trade-log/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { readClaudeToken } from "./agent-env.ts";
import { findTranscript } from "./find-transcript.ts";
import { LogsFolder } from "./logs-folder.ts";
import { modelPreset } from "./model-presets.ts";
import {
  dailyStartInstant,
  outsideStartWindow,
} from "./outside-start-window.ts";
import { ProcessMetricsLog } from "./process-metrics-log.ts";
import { FIXED_AGENTS, Roster } from "./roster.ts";
import {
  interruptTeamSession,
  openTeamSession,
  prepareFolders,
  runTeamSession,
} from "./run-team-session.ts";
import { SdkAgentSessions } from "./sdk-agent-sessions.ts";
import {
  localBaseUrl,
  ServerClient,
  ServerDenied,
  runnerSecret,
} from "./server-client.ts";
import { SyncedFolders } from "./synced-folders.ts";
import { takeRunnerLock } from "./take-runner-lock.ts";
import { makeTeamFolders, type TeamFolders } from "./team-folders.ts";
import { writeSkillPlugin } from "./team-skills.ts";
import { Team, type AgentTool } from "./team.ts";
import { TranscriptReporter } from "./transcript-reporter.ts";
import { UsageReport } from "./usage-report.ts";
import { withoutSecrets } from "./without-secrets.ts";

/** How long one part of a transcript may take to reach the site: a part is up to a megabyte. */
const TRANSCRIPT_LIMIT_MS = 30_000;

export interface RunnerProcessOptions {
  values: {
    agent?: string;
    prompt?: string;
    "base-url"?: string;
    /** `live` for the user's choice of stronger models; Haiku for every agent without it. */
    models?: string;
    /** The scheduled job started this runner process, for this time (`HH:MM`) of this computer's clock: it works only on a weekday from that time to two hours after it. */
    "scheduled-for"?: string;
    /** A file that holds the runner secret, in place of the environment's. */
    "secret-file"?: string;
  };
  env: Partial<Record<string, string>>;
  folders: TeamFolders;
  research: SourceProvider;
  /** Tools in place of the agent process's own web tools. */
  web?: readonly AgentTool[];
  /** Sets everything up and stops before the first model call. */
  dryRun?: boolean;
  /** A dev tool's clock, which only a development server takes as now: a scenario's made-up day. */
  clock?: () => Date;
  log: (line: string) => void;
}

/**
 * What `pnpm fund:runner` does: one team session (`runTeamSession`), or
 * one turn of the agent `values.agent` and no other.
 * A runner process started by hand works at any time. A runner process that
 * the scheduled job started ends before it touches a folder or the server
 * when it is not one of the job's starts. One runner process at a time
 * works in a team folder: a start while another runner process is alive
 * there ends at once. A scenario runs it with its own folders, research
 * source and web tools. A runner process that fails before a team session
 * begins or resumes tells the server why, so that the Desk shows it.
 */
export async function runRunnerProcess({
  values,
  env,
  folders,
  research,
  web,
  dryRun = false,
  clock,
  log,
}: RunnerProcessOptions): Promise<void> {
  const scheduledFor = values["scheduled-for"];
  let dailyStartAt: Date | undefined;
  if (scheduledFor !== undefined) {
    const now = new Date();
    const outside = outsideStartWindow(scheduledFor, now);
    if (outside !== null) {
      log(
        `Not a start of the scheduled job: ${outside}. The team did not work.`,
      );
      return;
    }
    dailyStartAt = dailyStartInstant(scheduledFor, now);
  }
  let solo: { agentId: string; prompt: string } | undefined;
  if (values.agent !== undefined) {
    if (values.prompt === undefined) {
      throw new Error("--agent needs --prompt with what to ask the agent.");
    }
    solo = { agentId: values.agent, prompt: values.prompt };
  }
  const preset = modelPreset(values.models);
  const usage = new UsageReport();
  const metrics = new ProcessMetricsLog();
  const roster = new Roster();
  const pm = roster.pm();
  const language = reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE);
  const secret =
    values["secret-file"] === undefined
      ? runnerSecret(env)
      : readFileSync(values["secret-file"], "utf8").trim();
  const claudeToken = readClaudeToken();
  const secrets = [secret, env.FUND_SEC_USER_AGENT, claudeToken].filter(
    (value): value is string => value !== undefined && value !== "",
  );
  const server = new ServerClient(
    values["base-url"] ?? localBaseUrl(),
    secret,
    { log, clock },
  );
  const lock = takeRunnerLock(folders.root);
  if (lock === null || !lock.isMine()) {
    log(
      `Another runner process of the team is busy in ${folders.root}: this one did not start.`,
    );
    return;
  }
  process.once("exit", lock.release);
  try {
    await runWith();
  } catch (error) {
    if (!dryRun && server.teamSessionId === undefined) {
      await reportStartFailure({
        server,
        agentId: pm.id,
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
    makeTeamFolders(
      folders,
      FIXED_AGENTS.map((agent) => agent.id),
    );
    writeSkillPlugin(folders.agentHome);
    const transcripts = new TranscriptReporter({
      send: (agentId, chunk) =>
        server.once("report_transcript", chunk, agentId, TRANSCRIPT_LIMIT_MS),
      fileOf: (agentSessionId) =>
        findTranscript(folders.agentHome, agentSessionId),
      clean: (text) => withoutSecrets(text, secrets),
      log,
    });
    try {
      await runSession(transcripts);
    } finally {
      await transcripts.close();
    }
  }

  async function runSession(transcripts: TranscriptReporter): Promise<void> {
    const files = new SyncedFolders(folders, server, log);
    const logs = new LogsFolder(server, folders, pm.id, roster.nameOf, log);
    const team = new Team({
      folders,
      roster,
      server,
      files,
      logs,
      research,
      sessions: new SdkAgentSessions({
        folders,
        preset,
        usage,
        metrics,
        log,
        transcripts,
        claudeToken,
      }),
      language,
      metrics,
      log,
      web,
    });
    const deps = {
      language,
      agents: team,
      server,
      folders,
      files,
      logs,
      roster,
      usage,
      metrics,
      log,
    };

    if (dryRun) {
      log(`Dry run of a team session, in ${folders.root}.`);
      log(`Agent process tools: ${team.builtInTools().join(", ") || "none"}.`);
      log(
        "The analysts the team has are known only at the start; a dry run starts nothing.",
      );
      for (const agent of roster.agents) {
        log(`${agent.id}: allowed ${team.allowedTools(agent).join(", ")}`);
      }
      log("Stopped before the first model call.");
      return;
    }

    const opened = await openTeamSession(
      { server, roster, metrics, log },
      dailyStartAt,
    );
    if (opened === null) return;

    log(
      `Models: ${(["pm", "risk", "analyst"] as const).map((role) => `${role} ${preset.models[role]}`).join(", ")}, a subagent ${preset.subagent} unless the call names another${preset.effort === undefined ? "" : `; effort ${preset.effort}`}; sign-in: ${claudeToken === undefined ? "the keychain's login" : "the saved subscription token"}.`,
    );

    const logUsage = () => {
      log("Usage of this runner process:");
      for (const line of usage.lines()) log(`  ${line}`);
    };
    const stop = () => {
      log("Stopped by the user: interrupting the team session.");
      void interruptTeamSession(
        { server, logs, metrics, log, language },
        pm.id,
        new Error("stopped"),
      ).finally(() => {
        log("Turns that the stop interrupted are not in the usage.");
        logUsage();
        process.exit(130);
      });
    };
    process.once("SIGINT", stop);

    try {
      if (solo !== undefined) {
        const { agentId, prompt } = solo;
        try {
          if (!roster.has(agentId)) {
            throw new Error(
              `There is no agent ${agentId} on the team. The agents are: ${roster.agents.map((agent) => agent.id).join(", ")}.`,
            );
          }
          await prepareFolders({
            server,
            folders,
            files,
            logs,
            roster,
            log,
          });
          await team.open();
          const said = await team.soloTurn(agentId, prompt);
          log(`${agentId} said:\n${said}`);
        } finally {
          await interruptTeamSession(
            { server, logs, metrics, log, language },
            pm.id,
            new Error("runner process for one agent"),
          );
        }
      } else {
        await runTeamSession(deps, { opened });
      }
    } finally {
      process.off("SIGINT", stop);
      logUsage();
    }
  }
}

const REASON_LENGTH = 1000;

/** Why no team session came of a runner process, in the report language, with no secret of the host program. */
export function startFailureReason(
  error: unknown,
  secrets: readonly string[],
  language: ReportLanguage,
): string {
  const say = sayIn(language);
  if (error instanceof ServerDenied && error.tool === "open_team_session") {
    const answer = `${String(error.status)}${error.code === undefined ? "" : ` ${error.code}`}`;
    return say(
      `The system denied the start of a team session (${answer}).`,
      `系统拒绝开始工作（${answer}）。`,
    );
  }
  const text = error instanceof Error ? error.message : String(error);
  return say(
    "The runner process failed before a team session began: ",
    "工作开始前运行就失败了：",
  ).concat(withoutSecrets(text, secrets).slice(0, REASON_LENGTH));
}

async function reportStartFailure({
  server,
  agentId,
  error,
  secrets,
  language,
}: {
  server: ServerClient;
  agentId: string;
  error: unknown;
  secrets: readonly string[];
  language: ReportLanguage;
}): Promise<void> {
  const reason = startFailureReason(error, secrets, language);
  // The runner process ends here: a wait for the server would keep it from ending.
  server.stopWaiting();
  try {
    await server.call("report_start_failure", { reason }, agentId);
  } catch {
    // The server may be what failed; nothing can tell it then.
  }
}
