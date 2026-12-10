import { runInSandbox, type SandboxAgent } from "../run-in-sandbox.ts";
import { agentPrivateDir, type TeamFolders } from "../team-folders.ts";
import type { AgentTool } from "../team.ts";
import type { Received } from "./check-message-log.ts";

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** Calls a tool that a scripted agent was given, and keeps the answer in its turn. */
export async function callTool(
  turn: Received,
  tools: AgentTool[],
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${turn.agent} has no tool ${name}.`);
  const result = await found.handler(input, {});
  const text = result.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  turn.answers.push(text);
  return text;
}

export const bashIn = (dir: string, command: string) =>
  `cd ${quote(dir)} && ${command}`;

/** Makes a command run in the agent's own folder. Commands otherwise start in the agent's workspace. */
export const inOwnFolder = (
  folders: TeamFolders,
  agentId: string,
  command: string,
) => bashIn(agentPrivateDir(folders, agentId), command);

/** Runs a command in the agent's sandbox, in its own folder. */
export const runInOwnFolder = (
  folders: TeamFolders,
  agent: SandboxAgent,
  command: string,
) => runInSandbox(folders, agent, inOwnFolder(folders, agent.id, command));

export const writeCommand = (file: string, content: string) =>
  `mkdir -p "$(dirname ${quote(file)})" && printf '%s\\n' ${quote(content)} > ${quote(file)}`;
