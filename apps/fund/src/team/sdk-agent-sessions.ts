import {
  createSdkMcpServer,
  query,
  type HookCallback,
  type McpSdkServerConfigWithInstance,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { z } from "zod";
import { AgentBrowsers } from "./agent-browsers.ts";
import { agentEnv } from "./agent-env.ts";
import { hasBrowser } from "./agent-tools.ts";
import { BROWSER } from "./browser-server.ts";
import { bySubagent, toolUseIdOf } from "./caller-of.ts";
import { contextTokens } from "./context-tokens.ts";
import { readCutAnswers } from "./find-transcript.ts";
import type { ModelPreset } from "./model-preset.ts";
import { toolName } from "./normalize-line.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import { subagents } from "./subagents.ts";
import { agentProcessDir, type TeamFolders } from "./team-folders.ts";
import { skillNames, skillPluginDir } from "./team-skills.ts";
import { SERVER, type AgentSessions, type AgentSessionCall } from "./team.ts";
import type { TranscriptReporter } from "./transcript-reporter.ts";
import { TurnInput } from "./turn-input.ts";
import type { UsageReport } from "./usage-report.ts";
import {
  RETRY_PAUSES_MS,
  AgentSessionFailure,
  withRetries,
} from "./with-retries.ts";

export interface SdkAgentSessionsOptions {
  folders: TeamFolders;
  /** The models of the portfolio manager and its sub-agents in this runner process, and the effort of the agent session. */
  preset: ModelPreset;
  /** The words and choices of the portfolio manager and its sub-agents. */
  values: HarnessValues;
  usage: UsageReport;
  metrics: ProcessMetricsLog;
  log: (line: string) => void;
  /** The pauses between the attempts of a turn. Defaults to `RETRY_PAUSES_MS`. */
  retryPauses?: readonly number[];
  /** Sends each agent session's transcript to the site. */
  transcripts?: TranscriptReporter;
  /** The subscription token that agent sessions sign in with. When not given, they use the keychain's login. */
  claudeToken?: string;
}

/**
 * Runs the agents' turns as Claude Agent SDK sessions. Each agent has one
 * agent session, kept for the whole runner process, and an agent session
 * never runs two turns at once. When the agent session fails during a turn,
 * the turn runs again (`withRetries`). `Team` does not see a failure that a
 * retry fixes.
 */
export class SdkAgentSessions implements AgentSessions {
  readonly #options: SdkAgentSessionsOptions;
  readonly #sessions = new Map<string, string>();
  readonly #running = new Set<{ close: () => void }>();
  readonly #busy = new Set<string>();
  /** Each agent session's window and the tokens at which it compacts, once the agent session has told them. */
  readonly #limits = new Map<string, { window: number; compactAt: number }>();
  readonly #compactions = new Map<string, number>();
  /** The call of the Agent tool that started each sub-agent, by the sub-agent's id. A message to a sub-agent that has ended starts it again. */
  readonly #startedBy = new Map<string, string>();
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
   * Stops every agent session, and keeps `error`, which every running turn
   * then throws. The runner calls this when a failure of its own stops the
   * runner process.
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

  /** One attempt of a turn. When the agent session fails, it throws an `AgentSessionFailure`. */
  async #attempt(call: AgentSessionCall, prompt: string): Promise<string> {
    const { agent, systemPrompt, tools, builtInTools, allowedTools } = call;
    const { folders, preset, values, transcripts, claudeToken } = this.#options;
    const model = preset.pm;
    /** The sub-agent that made each call that is on its way to a tool of the runner, by the call's id. */
    const bySubagents = new Map<string, string>();
    const browsers = hasBrowser(builtInTools)
      ? new AgentBrowsers(folders)
      : undefined;
    const noteCaller: HookCallback = (input) => {
      if (
        input.hook_event_name === "PreToolUse" &&
        input.agent_id !== undefined
      ) {
        if (input.tool_name.startsWith(`mcp__${SERVER}__`)) {
          bySubagents.set(input.tool_use_id, input.agent_id);
        }
        if (input.tool_name.startsWith(`mcp__${BROWSER}__`)) {
          browsers?.calledBy(input.tool_use_id, input.agent_id);
        }
      }
      return Promise.resolve({});
    };
    // SendMessage also reaches the other Claude sessions on this Mac, the user's own included.
    const keepToSubagents: HookCallback = (input) =>
      Promise.resolve(
        input.hook_event_name === "PreToolUse" &&
          !this.#startedBy.has(recipientOf(input.tool_input))
          ? {
              hookSpecificOutput: {
                hookEventName: "PreToolUse",
                permissionDecision: "deny",
                permissionDecisionReason: `You can send a message only to a sub-agent that you started, by its id. ${this.#startedBy.size === 0 ? "There is none now." : `The ids are: ${[...this.#startedBy.keys()].join(", ")}.`} A sub-agent from before an interruption of the session is gone.`,
              },
            }
          : {},
      );
    const closeBrowser: HookCallback = async (input) => {
      if (input.hook_event_name === "SubagentStop") {
        await browsers?.close(input.agent_id);
      }
      return {};
    };
    const skills = builtInTools.includes("Skill") ? skillNames(values) : [];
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
    let browserTools: McpSdkServerConfigWithInstance | undefined;
    try {
      browserTools = await browsers?.server();
    } catch (error) {
      await browsers?.closeAll();
      throw failure(error instanceof Error ? error.message : String(error));
    }
    const feed = new TurnInput(prompt);
    let run: ReturnType<typeof query>;
    try {
      run = query({
        prompt: feed.input(),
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
            [SERVER]: createSdkMcpServer({
              name: SERVER,
              tools: tools.map((given) => ({
                ...given,
                handler: (input, extra) => {
                  const id = toolUseIdOf(extra);
                  const caller =
                    id === undefined ? undefined : bySubagents.get(id);
                  if (id === undefined || caller === undefined) {
                    return given.handler(input, extra);
                  }
                  bySubagents.delete(id);
                  return given.handler(input, bySubagent(extra, caller));
                },
              })),
            }),
            ...(browserTools === undefined ? {} : { [BROWSER]: browserTools }),
          },
          // `disableAllHooks` turns off the hooks of settings files and plugins, not these.
          hooks: {
            PreToolUse: [
              { hooks: [noteCaller] },
              { matcher: "SendMessage", hooks: [keepToSubagents] },
            ],
            SubagentStop: [{ hooks: [closeBrowser] }],
          },
          agents: subagents(values, preset, {
            browser: browsers !== undefined,
          }),
          allowedTools: [...allowedTools],
          permissionMode: "dontAsk",
          cwd: agentProcessDir(folders, agent.id),
          env: agentEnv(process.env, folders.agentHome, preset, claudeToken),
          ...(sessionId === undefined ? {} : { resume: sessionId }),
        },
      });
    } catch (error) {
      feed.close();
      await browsers?.closeAll();
      throw failure(error instanceof Error ? error.message : String(error));
    }
    let failed: string | undefined;
    const toolNames = new Map<string, string>();
    const begun = new Set<string>();
    const results = { count: 0 };
    let lastResponse: string | undefined;
    this.#running.add(run);
    try {
      for await (const message of run) {
        if (this.#fatal) throw this.#fatal;
        if (message.type === "system" && message.subtype === "init") {
          startedId = message.session_id;
          this.#sessions.set(agent.id, message.session_id);
          transcripts?.watch(agent.id, message.session_id);
          void this.#readLimits(agent.id, run);
        }
        if (startedId !== undefined && startsSubagent(message)) {
          transcripts?.watch(agent.id, message.task_id, {
            id: startCall(message, this.#startedBy),
            startedBy: startedId,
          });
        }
        if (
          message.type === "system" &&
          message.subtype === "compact_boundary"
        ) {
          this.#compactions.set(
            agent.id,
            (this.#compactions.get(agent.id) ?? 0) + 1,
          );
        }
        const context = contextTokens(message);
        const limits = this.#limits.get(agent.id);
        if (
          context !== undefined &&
          context.response !== lastResponse &&
          limits !== undefined
        ) {
          lastResponse = context.response;
          call.onContext({
            tokens: context.tokens,
            ...limits,
            compactions: this.#compactions.get(agent.id) ?? 0,
          });
        }
        const read = readMessage(message, {
          agentId: agent.id,
          usage: this.#options.usage,
          metrics: this.#options.metrics,
          log: this.#options.log,
          onBuiltInTool: call.onBuiltInTool,
          onSubagent: call.onSubagent,
          subagents: begun,
          startedBy: this.#startedBy,
          toolNames,
          results,
        });
        if (read !== undefined) failed = read.failed;
        feed.read(message);
      }
    } catch (error) {
      if (this.#fatal) throw this.#fatal;
      throw failure(error instanceof Error ? error.message : String(error));
    } finally {
      feed.close();
      for (const id of begun) call.onSubagent({ kind: "end", id });
      this.#running.delete(run);
      run.close();
      await browsers?.closeAll();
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
    const said = feed.said();
    if (said === undefined)
      throw failure("the agent session ended without a result");
    return said;
  }

  /** Asks the agent session for its window once. When it does not answer, the next attempt asks again, and the context goes unreported meanwhile. */
  async #readLimits(
    agentId: string,
    run: ReturnType<typeof query>,
  ): Promise<void> {
    if (this.#limits.has(agentId)) return;
    try {
      const usage = await run.getContextUsage({ detail: "summary" });
      this.#limits.set(agentId, {
        window: usage.rawMaxTokens,
        compactAt: usage.autoCompactThreshold ?? usage.rawMaxTokens,
      });
    } catch {
      return;
    }
  }
}

type SubagentStart = Extract<
  SDKMessage,
  { type: "system"; subtype: "task_started" }
> & { tool_use_id: string };

/** Whether the message says that a call of the Agent tool started a sub-agent. */
function startsSubagent(message: SDKMessage): message is SubagentStart {
  return (
    message.type === "system" &&
    message.subtype === "task_started" &&
    message.task_type === "local_agent" &&
    message.ambient !== true &&
    message.tool_use_id !== undefined
  );
}

const recipientSchema = z.object({ to: z.string() });

/** Whom a call of SendMessage is for; empty when the call does not say. */
function recipientOf(input: unknown): string {
  return recipientSchema.safeParse(input).data?.to ?? "";
}

/**
 * The call of the Agent tool that started the sub-agent, which is what its
 * own messages, its transcript and the site know it by. When a message sets
 * the sub-agent to work again, the start names the call of SendMessage
 * instead. The first start of each sub-agent is noted in `startedBy`.
 */
function startCall(
  { task_id: id, tool_use_id: call }: SubagentStart,
  startedBy: Map<string, string>,
): string {
  const first = startedBy.get(id);
  if (first !== undefined) return first;
  startedBy.set(id, call);
  return call;
}

/** What `readMessage` counts with. */
export interface ReadDeps {
  agentId: string;
  usage: UsageReport;
  metrics: ProcessMetricsLog;
  log: (line: string) => void;
  onBuiltInTool: AgentSessionCall["onBuiltInTool"];
  onSubagent: AgentSessionCall["onSubagent"];
  /** The sub-agents of this attempt that began and have not ended, by the id of the call that started each. */
  subagents: Set<string>;
  /** The call of the Agent tool that started each sub-agent, by the sub-agent's id. */
  startedBy: Map<string, string>;
  /** The name of each tool call by its id, as it was counted. */
  toolNames: Map<string, string>;
  /** The results that this attempt of the turn gave so far. */
  results: { count: number };
}

/**
 * Counts one message of an agent session: its tool calls, failed tool
 * results, rate limits and usage.
 *
 * A message from a subagent names the agent's call that started it. Its tool
 * calls count as `subagent:<tool>`, and go to `onSubagent`, never to
 * `onBuiltInTool`. A subagent begins and ends with a task of the agent
 * session, and begins again when the agent sends it a message; other tasks,
 * such as a command run in the background, are not
 * subagents.
 *
 * Only the agent's own session gives a result. At a result, it returns why
 * the session failed, or no reason when the result is a success. A session
 * can give more than one result, for example after a subagent that ran in
 * the background ends. Then the last result counts. What the agent says
 * comes from `TurnInput`, which never takes a subagent's text.
 */
export function readMessage(
  message: SDKMessage,
  {
    agentId,
    usage,
    metrics,
    log,
    onBuiltInTool,
    onSubagent,
    subagents,
    startedBy,
    toolNames,
    results,
  }: ReadDeps,
): { failed: string | undefined } | undefined {
  switch (message.type) {
    case "assistant": {
      const startedBy = message.parent_tool_use_id;
      const bySubagent = startedBy !== null;
      if (bySubagent) usage.subagent(startedBy, message.message.model);
      for (const block of message.message.content) {
        if (block.type === "tool_use" || block.type === "server_tool_use") {
          const ours = block.name.startsWith(`mcp__${SERVER}__`);
          const tool = toolName(block.name);
          const name = bySubagent ? `subagent:${tool}` : tool;
          if (bySubagent)
            onSubagent({ kind: "tool", id: startedBy, name: tool });
          else if (!ours) onBuiltInTool(name);
          usage.toolCall(name);
          metrics.toolCall(agentId, name);
          toolNames.set(block.id, name);
          log(`   ${agentId} -> ${name}`);
        }
      }
      return undefined;
    }
    case "user": {
      const { content } = message.message;
      if (typeof content === "string") return undefined;
      for (const block of content) {
        if (block.type === "tool_result" && block.is_error === true) {
          metrics.failedToolCall(
            agentId,
            toolNames.get(block.tool_use_id) ?? "unknown",
          );
        }
      }
      return undefined;
    }
    case "system": {
      if (startsSubagent(message)) {
        const id = startCall(message, startedBy);
        subagents.add(id);
        onSubagent({
          kind: "start",
          id,
          type: message.subagent_type ?? "",
          about: message.description,
        });
      } else if (message.subtype === "task_notification") {
        const id = startedBy.get(message.task_id);
        if (id !== undefined && subagents.delete(id)) {
          onSubagent({ kind: "end", id });
        }
      }
      return undefined;
    }
    case "rate_limit_event":
      usage.rate(message.rate_limit_info);
      return undefined;
    case "result":
      results.count += 1;
      metrics.usage(
        agentId,
        usage.result(
          agentId,
          message.session_id,
          message.total_cost_usd,
          message.modelUsage,
          results.count > 1,
        ),
      );
      if (message.subtype !== "success") {
        return { failed: `${message.subtype}: ${message.errors.join("; ")}` };
      }
      return { failed: undefined };
    default:
      return undefined;
  }
}
