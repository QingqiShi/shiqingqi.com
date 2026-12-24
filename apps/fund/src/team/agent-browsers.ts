import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  CallToolRequestSchema,
  CallToolResultSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import {
  BROWSER,
  BROWSER_TOOL_NAMES,
  browserServer,
  type BrowserUser,
} from "./browser-server.ts";
import { toolUseIdOf } from "./caller-of.ts";
import type { TeamFolders } from "./team-folders.ts";

/** The key of the portfolio manager's browser. A sub-agent's key is its id. */
const PM = "pm";

/** Longer than any wait that Playwright MCP allows a tool. */
const CALL_TIMEOUT_MS = 180_000;

function failed(error: unknown): CallToolResult {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text", text: `The browser failed: ${reason}` }],
  };
}

/**
 * The browsers of one agent session: one for the portfolio manager and one
 * for each running sub-agent. The Claude Agent SDK starts an MCP server once
 * for all sub-agents of a type, so two researchers would act on the same
 * tabs. So the agents call one server in this program, which passes each
 * call on to the Playwright MCP process of the agent that made it.
 */
export class AgentBrowsers {
  readonly #folders: TeamFolders;
  readonly #open = new Map<string, Promise<Client>>();
  /** The sub-agent that made each call that is on its way here, by the call's id. */
  readonly #callers = new Map<string, string>();
  #closed = false;

  constructor(folders: TeamFolders) {
    this.#folders = folders;
  }

  /** The server that the agents call. Its tools are those of Playwright MCP that an agent may call. */
  async server(): Promise<McpSdkServerConfigWithInstance> {
    const listed = await (await this.#browserOf(PM)).listTools();
    const tools = listed.tools
      .filter(({ name }) => BROWSER_TOOL_NAMES.has(name))
      .map((tool) => ({
        ...tool,
        _meta: { ...tool._meta, "anthropic/alwaysLoad": true },
      }));
    const instance = new McpServer(
      { name: BROWSER, version: "1.0.0" },
      { capabilities: { tools: {} } },
    );
    instance.server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools,
    }));
    instance.server.setRequestHandler(
      CallToolRequestSchema,
      ({ params }, extra) => {
        const id = toolUseIdOf(extra);
        const caller = id === undefined ? undefined : this.#callers.get(id);
        if (id !== undefined) this.#callers.delete(id);
        return this.call(caller ?? PM, params.name, params.arguments ?? {});
      },
    );
    return { type: "sdk", name: BROWSER, instance };
  }

  /** Notes that the sub-agent `subagentId` made the call `toolUseId`. */
  calledBy(toolUseId: string, subagentId: string): void {
    this.#callers.set(toolUseId, subagentId);
  }

  /** Calls a tool on the browser of `caller`. A failure is an answer, because a throw would end the agent session. */
  async call(
    caller: string,
    name: string,
    input: Record<string, unknown>,
  ): Promise<CallToolResult> {
    if (!BROWSER_TOOL_NAMES.has(name)) {
      return failed(new Error(`there is no tool ${name}.`));
    }
    try {
      const browser = await this.#browserOf(caller);
      return CallToolResultSchema.parse(
        await browser.callTool({ name, arguments: input }, undefined, {
          timeout: CALL_TIMEOUT_MS,
        }),
      );
    } catch (error) {
      return failed(error);
    }
  }

  /** Closes the browser of an agent that stopped. When the agent goes on later, its next call opens a new one. */
  async close(caller: string): Promise<void> {
    const open = this.#open.get(caller);
    this.#open.delete(caller);
    try {
      await (await open)?.close();
    } catch {
      // A browser that did not start has nothing to close.
    }
  }

  async closeAll(): Promise<void> {
    this.#closed = true;
    await Promise.all([...this.#open.keys()].map((key) => this.close(key)));
  }

  #browserOf(caller: string): Promise<Client> {
    if (this.#closed) throw new Error("the agent session is over.");
    const open = this.#open.get(caller);
    if (open !== undefined) return open;
    const started = this.#start(caller, caller === PM ? "pm" : "sub-agents");
    this.#open.set(caller, started);
    started.catch(() => {
      this.#forget(caller, started);
    });
    return started;
  }

  async #start(caller: string, user: BrowserUser): Promise<Client> {
    const { command, args } = await browserServer(this.#folders, user);
    const client = new Client({ name: "paper-fund", version: "1.0.0" });
    client.onclose = () => {
      this.#forget(caller, this.#open.get(caller));
    };
    await client.connect(
      new StdioClientTransport({ command, args, stderr: "ignore" }),
    );
    return client;
  }

  /** Drops a browser that ended by itself, so that the agent's next call opens a new one. */
  #forget(caller: string, ended: Promise<Client> | undefined): void {
    if (ended !== undefined && this.#open.get(caller) === ended) {
      this.#open.delete(caller);
    }
  }
}
