import { runInSandbox, type SandboxSeat } from "../run-in-sandbox.ts";
import { seatPrivateDir, type TeamFolders } from "../team-folders.ts";
import type { SeatTool } from "../team.ts";
import type { Received } from "./check-record.ts";

const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** Calls a tool that a canned seat was given, and keeps the answer in its turn. */
export async function callTool(
  turn: Received,
  tools: SeatTool[],
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${turn.seat} has no tool ${name}.`);
  const result = await found.handler(input, {});
  const text = result.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  turn.answers.push(text);
  return text;
}

export const bashIn = (dir: string, command: string) =>
  `cd ${quote(dir)} && ${command}`;

/** A command that runs in the seat's own folder, not in its workspace where commands start. */
export const inOwnFolder = (
  folders: TeamFolders,
  seatId: string,
  command: string,
) => bashIn(seatPrivateDir(folders, seatId), command);

/** Runs a command in the seat's sandbox, in its own folder. */
export const runInOwnFolder = (
  folders: TeamFolders,
  seat: SandboxSeat,
  command: string,
) => runInSandbox(folders, seat, inOwnFolder(folders, seat.id, command));

export const writeCommand = (file: string, content: string) =>
  `mkdir -p "$(dirname ${quote(file)})" && printf '%s\\n' ${quote(content)} > ${quote(file)}`;
