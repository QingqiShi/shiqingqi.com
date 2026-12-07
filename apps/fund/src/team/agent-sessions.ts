import {
  createSdkMcpServer,
  query,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { agentEnv } from "./agent-env.ts";
import { readTranscript, type OwnerTraces } from "./audit-transcript.ts";
import type { ModelPlan } from "./model-plans.ts";
import type { OperationsLog } from "./operations-log.ts";
import { spawnWithToken } from "./spawn-with-token.ts";
import { seatProcessDir, type TeamFolders } from "./team-folders.ts";
import { skillPluginDir, TEAM_SKILLS } from "./team-skills.ts";
import { SERVER, type SeatSessions, type SessionCall } from "./team.ts";
import type { TranscriptReporter } from "./transcript-reporter.ts";
import type { UsageReport } from "./usage-report.ts";
import {
  RETRY_PAUSES_MS,
  SessionFailure,
  withRetries,
} from "./with-retries.ts";

/** The tools whose calls `Team` logs itself. */
const STDERR_TAIL_CHARS = 1000;

const LOGGED_BY_TEAM = new Set([
  "speak",
  "send_message",
  "raise_hand",
  "lower_hand",
]);

export interface AgentSessionsOptions {
  folders: TeamFolders;
  /** The model of each role in this run, and the effort of every session. */
  plan: ModelPlan;
  /** What the usage report counts in each session's transcript. */
  owner: OwnerTraces;
  usage: UsageReport;
  operations: OperationsLog;
  log: (line: string) => void;
  /** The pauses between the attempts of a turn; `RETRY_PAUSES_MS` when not given. */
  retryPauses?: readonly number[];
  /** Gives the site each session's transcript. */
  transcripts?: TranscriptReporter;
  /** The subscription token the agent processes sign in with; the keychain's login when not given. */
  claudeToken?: string;
}

/**
 * The seats' turns as Claude Agent SDK sessions. Each seat has one
 * session, kept for the run, which never runs two turns at once. A turn
 * whose session fails runs again (`withRetries`), and `Team` does not see
 * a failure that a retry solved.
 */
export class AgentSessions implements SeatSessions {
  readonly #options: AgentSessionsOptions;
  readonly #sessions = new Map<string, string>();
  readonly #running = new Set<{ close: () => void }>();
  readonly #busy = new Set<string>();
  #fatal: Error | undefined;
  readonly #stopped: Promise<void>;
  #onStop: () => void = () => {};

  constructor(options: AgentSessionsOptions) {
    this.#options = options;
    this.#stopped = new Promise((resolve) => {
      this.#onStop = resolve;
    });
  }

  /**
   * Stops every session. A failure of the program stops the run, so the
   * program keeps the error and stops all sessions itself.
   */
  stop(error: Error): void {
    this.#fatal ??= error;
    this.#onStop();
    for (const running of this.#running) running.close();
  }

  async run(call: SessionCall): Promise<string> {
    const { seat } = call;
    if (this.#busy.has(seat.id)) {
      throw new Error(`${seat.id}'s session is already in a turn.`);
    }
    this.#busy.add(seat.id);
    try {
      return await withRetries(
        seat.id,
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
      this.#busy.delete(seat.id);
    }
  }

  /** One attempt of a turn; a failure of the session is a `SessionFailure`. */
  async #attempt(call: SessionCall, prompt: string): Promise<string> {
    const { seat, systemPrompt, tools, builtInTools, allowedTools } = call;
    const { folders, owner, plan, transcripts, claudeToken } = this.#options;
    const model = plan.models[seat.role];
    const skills = builtInTools.includes("Skill") ? TEAM_SKILLS : [];
    const sessionId = this.#sessions.get(seat.id);
    let startedId: string | undefined;
    let stderrTail = "";
    const failure = (reason: string) => new SessionFailure(reason, startedId);
    const processFailure = (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      const tail = stderrTail.trim();
      return failure(
        tail === "" ? reason : `${reason}. Its last output: ${tail}`,
      );
    };
    if (prompt === call.prompt) {
      if (call.parts !== undefined) {
        transcripts?.composed(seat.id, prompt, call.parts);
      }
    } else {
      transcripts?.composed(seat.id, prompt, [
        { kind: "program", text: prompt },
      ]);
    }
    let run: ReturnType<typeof query>;
    try {
      run = query({
        prompt,
        options: {
          model,
          ...(plan.effort === undefined ? {} : { effort: plan.effort }),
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
          cwd: seatProcessDir(folders, seat.id),
          env: agentEnv(process.env, folders.agentHome, model),
          ...(claudeToken === undefined
            ? {}
            : {
                spawnClaudeCodeProcess: spawnWithToken(claudeToken, (text) => {
                  stderrTail = (stderrTail + text).slice(-STDERR_TAIL_CHARS);
                }),
              }),
          ...(sessionId === undefined ? {} : { resume: sessionId }),
        },
      });
    } catch (error) {
      throw processFailure(error);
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
          this.#sessions.set(seat.id, message.session_id);
          transcripts?.watch(seat.id, message.session_id);
        }
        const read = this.#read(message, call, toolNames);
        if (read?.said !== undefined) said = read.said;
        if (read?.failed !== undefined) failed = read.failed;
      }
    } catch (error) {
      if (this.#fatal) throw this.#fatal;
      throw processFailure(error);
    } finally {
      this.#running.delete(run);
      run.close();
      if (startedId !== undefined) transcripts?.nudge(startedId);
    }
    if (this.#fatal) throw this.#fatal;
    if (startedId !== undefined) {
      const findings = readTranscript(folders.agentHome, startedId, owner);
      if (findings !== undefined) {
        this.#options.usage.transcript(startedId, findings);
      }
    }
    if (failed !== undefined) throw failure(failed);
    if (said === undefined) throw failure("the session ended without a result");
    return said;
  }

  /**
   * Counts one message of a session (tool calls, failed tool results, the
   * rate limits and the usage; `toolNames` keeps the name of each call by
   * its id), and gives the final text, or why the session failed, when it
   * is the result.
   */
  #read(
    message: SDKMessage,
    { seat, onBuiltInTool, hearing }: SessionCall,
    toolNames: Map<string, string>,
  ): { said?: string; failed?: string } | undefined {
    const { usage, operations, log } = this.#options;
    switch (message.type) {
      case "assistant":
        for (const block of message.message.content) {
          if (block.type === "tool_use" || block.type === "server_tool_use") {
            const ours = block.name.startsWith(`mcp__${SERVER}__`);
            const name = block.name.replace(`mcp__${SERVER}__`, "");
            if (!ours) onBuiltInTool(name);
            usage.toolCall(name);
            operations.toolCall(seat.id, name);
            toolNames.set(block.id, name);
            if (!LOGGED_BY_TEAM.has(name)) log(`   ${seat.id} -> ${name}`);
          }
        }
        return undefined;
      case "user": {
        const { content } = message.message;
        if (typeof content === "string") return undefined;
        for (const block of content) {
          if (block.type === "tool_result" && block.is_error === true) {
            operations.failedToolCall(
              seat.id,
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
        operations.usage(
          seat.id,
          usage.result(
            seat.id,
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
