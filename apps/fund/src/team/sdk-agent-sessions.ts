import {
  createSdkMcpServer,
  query,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { agentEnv } from "./agent-env.ts";
import { readCutAnswers } from "./find-transcript.ts";
import type { ModelPreset } from "./model-presets.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import { agentProcessDir, type TeamFolders } from "./team-folders.ts";
import { skillPluginDir, TEAM_SKILLS } from "./team-skills.ts";
import { SERVER, type AgentSessions, type AgentSessionCall } from "./team.ts";
import type { TranscriptReporter } from "./transcript-reporter.ts";
import type { UsageReport } from "./usage-report.ts";
import {
  RETRY_PAUSES_MS,
  AgentSessionFailure,
  withRetries,
} from "./with-retries.ts";

/** The tools whose calls `Team` logs itself. */
const LOGGED_BY_TEAM = new Set([
  "speak",
  "send_private_message",
  "raise_hand",
  "lower_hand",
]);

export interface SdkAgentSessionsOptions {
  folders: TeamFolders;
  /** The model of each role in this runner process, and the effort of every agent session. */
  preset: ModelPreset;
  usage: UsageReport;
  metrics: ProcessMetricsLog;
  log: (line: string) => void;
  /** The pauses between the attempts of a turn; `RETRY_PAUSES_MS` when not given. */
  retryPauses?: readonly number[];
  /** Gives the site each agent session's transcript. */
  transcripts?: TranscriptReporter;
  /** The subscription token the agent processes sign in with; the keychain's login when not given. */
  claudeToken?: string;
}

/**
 * The agents' turns as Claude Agent SDK sessions. Each agent has one agent
 * session, kept for the runner process, which never runs two turns at once.
 * A turn whose agent session fails runs again (`withRetries`), and `Team`
 * does not see a failure that a retry solved.
 */
export class SdkAgentSessions implements AgentSessions {
  readonly #options: SdkAgentSessionsOptions;
  readonly #sessions = new Map<string, string>();
  readonly #running = new Set<{ close: () => void }>();
  readonly #busy = new Set<string>();
  #fatal: Error | undefined;
  readonly #stopped: Promise<void>;
  #onStop: () => void = () => {};

  constructor(options: SdkAgentSessionsOptions) {
    this.#options = options;
    this.#stopped = new Promise((resolve) => {
      this.#onStop = resolve;
    });
  }

  /**
   * Stops every agent session. A failure of the program stops the runner
   * process, so the program keeps the error and stops all agent sessions
   * itself.
   */
  stop(error: Error): void {
    this.#fatal ??= error;
    this.#onStop();
    for (const running of this.#running) running.close();
  }

  async run(call: AgentSessionCall): Promise<string> {
    const { agent } = call;
    if (this.#busy.has(agent.id)) {
      throw new Error(`${agent.id}'s agent session is already in a turn.`);
    }
    this.#busy.add(agent.id);
    try {
      return await withRetries(
        agent.id,
        call.prompt,
        (prompt) => this.#attempt(call, prompt),
        {
          pauses: this.#options.retryPauses ?? RETRY_PAUSES_MS,
          wait: (ms) =>
            Promise.race([
              new Promise<void>((resolve) => {
                setTimeout(resolve, ms);
              }),
              this.#stopped,
            ]),
          stopped: () => this.#fatal,
          afterFailedAttempt: call.afterFailedAttempt,
        },
      );
    } finally {
      this.#busy.delete(agent.id);
    }
  }

  /** One attempt of a turn; a failure of the agent session is an `AgentSessionFailure`. */
  async #attempt(call: AgentSessionCall, prompt: string): Promise<string> {
    const { agent, systemPrompt, tools, builtInTools, allowedTools } = call;
    const { folders, preset, transcripts, claudeToken } = this.#options;
    const model = preset.models[agent.role];
    const skills = builtInTools.includes("Skill") ? TEAM_SKILLS : [];
    const sessionId = this.#sessions.get(agent.id);
    let startedId: string | undefined;
    const failure = (reason: string) =>
      new AgentSessionFailure(reason, startedId);
    if (prompt === call.prompt) {
      if (call.parts !== undefined) {
        transcripts?.composed(agent.id, prompt, call.parts);
      }
    } else {
      transcripts?.composed(agent.id, prompt, [
        { kind: "program", text: prompt },
      ]);
    }
    let run: ReturnType<typeof query>;
    try {
      run = query({
        prompt,
        options: {
          model,
          ...(preset.effort === undefined ? {} : { effort: preset.effort }),
          thinking: { type: "adaptive", display: "summarized" },
          systemPrompt,
          settingSources: [],
          settings: { disableAllHooks: true },
          plugins:
            skills.length === 0
              ? []
              : [{ type: "local", path: skillPluginDir(folders.agentHome) }],
          skills: [...skills],
          strictMcpConfig: true,
          tools: [...builtInTools],
          mcpServers: {
            [SERVER]: createSdkMcpServer({ name: SERVER, tools }),
          },
          allowedTools: [...allowedTools],
          permissionMode: "dontAsk",
          cwd: agentProcessDir(folders, agent.id),
          env: agentEnv(process.env, folders.agentHome, model, claudeToken),
          ...(sessionId === undefined ? {} : { resume: sessionId }),
        },
      });
    } catch (error) {
      throw failure(error instanceof Error ? error.message : String(error));
    }
    let said: string | undefined;
    let failed: string | undefined;
    const toolNames = new Map<string, string>();
    this.#running.add(run);
    try {
      for await (const message of run) {
        if (this.#fatal) throw this.#fatal;
        if (message.type === "system" && message.subtype === "init") {
          startedId = message.session_id;
          this.#sessions.set(agent.id, message.session_id);
          transcripts?.watch(agent.id, message.session_id);
        }
        const read = this.#read(message, call, toolNames);
        if (read?.said !== undefined) said = read.said;
        if (read?.failed !== undefined) failed = read.failed;
      }
    } catch (error) {
      if (this.#fatal) throw this.#fatal;
      throw failure(error instanceof Error ? error.message : String(error));
    } finally {
      this.#running.delete(run);
      run.close();
      if (startedId !== undefined) transcripts?.nudge(startedId);
    }
    if (this.#fatal) throw this.#fatal;
    if (startedId !== undefined) {
      const cutAnswers = readCutAnswers(folders.agentHome, startedId);
      if (cutAnswers !== undefined) {
        this.#options.usage.transcript(startedId, cutAnswers);
      }
    }
    if (failed !== undefined) throw failure(failed);
    if (said === undefined)
      throw failure("the agent session ended without a result");
    return said;
  }

  /**
   * Counts one message of an agent session (tool calls, failed tool
   * results, the rate limits and the usage; `toolNames` keeps the name of
   * each call by its id), and gives the final text, or why the agent session
   * failed, when it is the result.
   */
  #read(
    message: SDKMessage,
    { agent, onBuiltInTool, hearing }: AgentSessionCall,
    toolNames: Map<string, string>,
  ): { said?: string; failed?: string } | undefined {
    const { usage, metrics, log } = this.#options;
    switch (message.type) {
      case "assistant":
        for (const block of message.message.content) {
          if (block.type === "tool_use" || block.type === "server_tool_use") {
            const ours = block.name.startsWith(`mcp__${SERVER}__`);
            const name = block.name.replace(`mcp__${SERVER}__`, "");
            if (!ours) onBuiltInTool(name);
            usage.toolCall(name);
            metrics.toolCall(agent.id, name);
            toolNames.set(block.id, name);
            if (!LOGGED_BY_TEAM.has(name)) log(`   ${agent.id} -> ${name}`);
          }
        }
        return undefined;
      case "user": {
        const { content } = message.message;
        if (typeof content === "string") return undefined;
        for (const block of content) {
          if (block.type === "tool_result" && block.is_error === true) {
            metrics.failedToolCall(
              agent.id,
              toolNames.get(block.tool_use_id) ?? "unknown",
            );
          }
        }
        return undefined;
      }
      case "rate_limit_event":
        usage.rate(message.rate_limit_info);
        return undefined;
      case "result":
        metrics.usage(
          agent.id,
          usage.result(
            agent.id,
            message.session_id,
            message.total_cost_usd,
            message.modelUsage,
            hearing(),
          ),
        );
        if (message.subtype !== "success") {
          return {
            failed: `${message.subtype}: ${message.errors.join("; ")}`,
          };
        }
        return { said: message.result };
      default:
        return undefined;
    }
  }
}
