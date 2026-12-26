import { readFileSync } from "node:fs";
import type { HarnessValues } from "@tuja/agent-harness/types";
import {
  reportLanguageFromEnv,
  sayIn,
  type ReportLanguage,
} from "#src/fund/trade-log/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import { readClaudeToken } from "./agent-env.ts";
import { ExitGuard } from "./exit-guard.ts";
import { findSubagentTranscript, findTranscript } from "./find-transcript.ts";
import { LogsFolder } from "./logs-folder.ts";
import { modelPreset, presetName } from "./model-preset.ts";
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
import { sendTeamExpenses } from "./send-team-expenses.ts";
import {
  localBaseUrl,
  ServerClient,
  ServerDenied,
  runnerSecret,
} from "./server-client.ts";
import { subagents } from "./subagents.ts";
import { SyncedFolders } from "./synced-folders.ts";
import { takeRunnerLock } from "./take-runner-lock.ts";
import { makeTeamFolders, type TeamFolders } from "./team-folders.ts";
import { writeSkillPlugin } from "./team-skills.ts";
import { Team, type AgentTool } from "./team.ts";
import { TranscriptReporter } from "./transcript-reporter.ts";
import { UsageReport } from "./usage-report.ts";
import { withoutSecrets } from "./without-secrets.ts";

/** The time limit for sending one chunk of a transcript to the site. A chunk is up to 1 MB. */
const TRANSCRIPT_LIMIT_MS = 30_000;

export interface RunnerProcessOptions {
  values: {
    agent?: string;
    prompt?: string;
    "base-url"?: string;
    /** `live` for the stronger models that the user chose. Without it every agent runs on Haiku. */
    models?: string;
    /** Set when the scheduled job started this runner process for this time (`HH:MM`) on this computer's clock. The runner process then works only on a weekday, from that time to two hours after it. */
    "scheduled-for"?: string;
    /** A file with the runner secret, used instead of the secret in the environment. */
    "secret-file"?: string;
    /** Set when the Mac's listener started this runner process for the user's request on the Manager page. When another runner process holds the team folder, this one then tells the server so. */
    "on-request"?: boolean;
  };
  env: Partial<Record<string, string>>;
  folders: TeamFolders;
  research: SourceProvider;
  /** Tools that replace the web tools built into the Claude Agent SDK. */
  web?: readonly AgentTool[];
  /** Sets everything up and stops before the first model call. */
  dryRun?: boolean;
  /** A clock from a dev tool, such as a scenario's made-up day. Only a development server accepts it as the current time. */
  clock?: () => Date;
  log: (line: string) => void;
}

/**
 * What `pnpm fund:runner` does: runs one team session (`runTeamSession`),
 * or one turn of the agent `values.agent` and no other agent.
 * A runner process started by hand works at any time. When the scheduled
 * job starts a runner process outside the job's start window, the runner
 * process ends before it touches a folder or the server. Only one runner
 * process works in a team folder at a time: a runner process that starts
 * while another is alive there ends at once, and tells the server so when it
 * started for the user's request. A scenario runs it with its
 * own folders, research source and web tools. When a runner process fails
 * before a team session begins or resumes, it tells the server why, so that
 * the site shows it. Once a team session is open, a stop signal or an
 * uncaught error interrupts it the way a failure does (`ExitGuard`), so the
 * runner events and the transcripts are sent and sealed before the runner
 * process exits. At its start and at its end, the runner process sends the
 * cost of every agent in `logs/metrics/` (`sendTeamExpenses`), so the costs
 * that the end of one runner process could not send go with the next one.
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
      throw new Error("--agent needs --prompt, the text to give the agent.");
    }
    solo = { agentId: values.agent, prompt: values.prompt };
  }
  const models = presetName(values.models);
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
      `Another runner process is working in ${folders.root}, so this one did not start.`,
    );
    if (values["on-request"] === true) {
      await reportStartFailure(
        server,
        pm.id,
        sayIn(language)(
          "Another runner process was already working in the team folder on your computer, so the start you asked for did not run.",
          "你的电脑上已经有另一个运行进程在团队文件夹里工作，所以你要求的这次开工没有进行。",
        ),
      );
    }
    return;
  }
  process.once("exit", lock.release);
  try {
    await runWith();
  } catch (error) {
    if (!dryRun && server.teamSessionId === undefined) {
      await reportStartFailure(
        server,
        pm.id,
        startFailureReason(error, secrets, language),
      );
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
    const harness = await server.harnessValues();
    writeSkillPlugin(folders.agentHome, harness);
    if (!dryRun) await sendTeamExpenses(server, folders, pm.id, log);
    const transcripts = new TranscriptReporter({
      send: (agentId, segment) =>
        server.once(
          "write_transcript_segment",
          segment,
          agentId,
          TRANSCRIPT_LIMIT_MS,
        ),
      fileOf: (agentSessionId, subagent) =>
        subagent === undefined
          ? findTranscript(folders.agentHome, agentSessionId)
          : findSubagentTranscript(
              folders.agentHome,
              subagent.startedBy,
              agentSessionId,
            ),
      clean: (text) => withoutSecrets(text, secrets),
      log,
    });
    const guard = new ExitGuard({ log });
    try {
      await runSession(transcripts, guard, harness);
    } catch (error) {
      if (!guard.stoppedBy(error)) throw error;
    } finally {
      await transcripts.close();
      guard.release();
      if (!dryRun) {
        // The runner process is about to end, and a wait for a server that cannot be reached would keep it alive.
        server.stopWaiting();
        await sendTeamExpenses(server, folders, pm.id, log);
      }
    }
  }

  async function runSession(
    transcripts: TranscriptReporter,
    guard: ExitGuard,
    harness: HarnessValues,
  ): Promise<void> {
    const preset = modelPreset(models, harness);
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
        values: harness,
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
      values: harness,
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
      log(`Built-in tools: ${team.builtInTools().join(", ") || "none"}.`);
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
    guard.watch({
      stop: (error) => {
        void team.stop(error);
      },
      close: async () => {
        await Promise.all([team.closed("interrupted"), transcripts.close()]);
      },
    });

    log(
      `Models: pm ${preset.pm}, ${Object.entries(
        subagents(harness, preset, { browser: false }),
      )
        .map(([id, { model }]) => `${id} ${String(model)}`)
        .join(
          ", ",
        )}, any other sub-agent ${preset.subagent}${preset.forceSubagent ? "" : " unless the call names another"}${preset.effort === undefined ? "" : `; effort ${preset.effort}`}; sign-in: ${claudeToken === undefined ? "the keychain's login" : "the saved subscription token"}.`,
    );

    try {
      if (solo !== undefined) {
        const { agentId, prompt } = solo;
        try {
          if (!roster.has(agentId)) {
            throw new Error(
              `There is no agent ${agentId} on the team. The agents are: ${roster.agents.map((agent) => agent.id).join(", ")}.`,
            );
          }
          await prepareFolders(
            {
              server,
              folders,
              files,
              logs,
              roster,
              log,
            },
            opened,
          );
          await team.open();
          const said = await team.soloTurn(agentId, prompt);
          log(`${agentId} said:\n${said}`);
        } finally {
          await team.closed("interrupted");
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
      if (guard.stopping) {
        log("The usage leaves out turns that the stop interrupted.");
      }
      log("Usage of this runner process:");
      for (const line of usage.lines()) log(`  ${line}`);
    }
  }
}

const REASON_LENGTH = 1000;

/** Why a runner process did not begin a team session, in the report language, with every secret removed. */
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

async function reportStartFailure(
  server: ServerClient,
  agentId: string,
  reason: string,
): Promise<void> {
  // The runner process is about to end, and a pending wait for the server would keep it alive.
  server.stopWaiting();
  try {
    await server.call("report_start_failure", { reason }, agentId);
  } catch {
    // If the server is what failed, there is no one to tell.
  }
}
