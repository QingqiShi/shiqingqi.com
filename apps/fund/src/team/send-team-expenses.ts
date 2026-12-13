import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  EXPENSES_PER_CALL,
  type TeamExpenseEntry,
} from "#src/fund/runner/runner-tool-inputs.ts";
import { movedCutover } from "./migrate-team-folder.ts";
import type { ServerClient } from "./server-client.ts";
import type { TeamFolders } from "./team-folders.ts";

const fileSchema = z.object({ processes: z.array(z.unknown()) });
const processSchema = z.object({
  agents: z.record(z.string(), z.object({ costUsd: z.number() })),
});
const answerSchema = z.object({
  booked: z.number(),
  unknownTeamSessions: z.array(z.string()),
});

/**
 * The cost of each agent in each runner process, from every file in
 * `logs/metrics/`, and in the metrics that the latest move of the former
 * team's copies took aside (`moveFormerTeamAside`), so that a cost not yet
 * booked at that move is still sent. A file or a process that cannot be read
 * is skipped with a warning.
 */
export async function readTeamExpenses(
  folders: Pick<TeamFolders, "logs" | "formerTeam">,
  log: (line: string) => void,
): Promise<TeamExpenseEntry[]> {
  const cutover = movedCutover(folders);
  const entries: TeamExpenseEntry[] = [];
  for (const folder of [
    ...(cutover === undefined
      ? []
      : [path.join(folders.formerTeam, cutover, "logs", "metrics")]),
    path.join(folders.logs, "metrics"),
  ]) {
    entries.push(...(await readMetricsFolder(folder, log)));
  }
  return entries;
}

async function readMetricsFolder(
  folder: string,
  log: (line: string) => void,
): Promise<TeamExpenseEntry[]> {
  let names: string[];
  try {
    names = (await readdir(folder)).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const entries: TeamExpenseEntry[] = [];
  for (const name of names.sort()) {
    const teamSession = name.slice(0, -".json".length);
    let processes: unknown[];
    try {
      processes = fileSchema.parse(
        JSON.parse(await readFile(path.join(folder, name), "utf8")),
      ).processes;
    } catch (error) {
      log(
        `Team expenses: ${path.join(folder, name)} could not be read, so its costs were not sent (${error instanceof Error ? error.message : String(error)}).`,
      );
      continue;
    }
    processes.forEach((run, index) => {
      const parsed = processSchema.safeParse(run);
      if (!parsed.success) {
        log(
          `Team expenses: runner process ${String(index)} in ${path.join(folder, name)} has no costs in the expected form, so they were not sent.`,
        );
        return;
      }
      for (const [agent, { costUsd }] of Object.entries(parsed.data.agents)) {
        if (costUsd > 0) {
          entries.push({ teamSession, process: index, agent, usd: costUsd });
        }
      }
    });
  }
  return entries;
}

/**
 * Sends the cost of every agent in every runner process in `logs/metrics/`
 * to the server, which books each one once (`record_expenses`). It never
 * throws: a failure only leaves the costs for the next runner process to
 * send.
 */
export async function sendTeamExpenses(
  server: Pick<ServerClient, "call">,
  folders: Pick<TeamFolders, "logs" | "formerTeam">,
  agentId: string,
  log: (line: string) => void,
): Promise<void> {
  try {
    const entries = await readTeamExpenses(folders, log);
    let booked = 0;
    const unknown = new Set<string>();
    for (let start = 0; start < entries.length; start += EXPENSES_PER_CALL) {
      const answer = await server.call(
        "record_expenses",
        { expenses: entries.slice(start, start + EXPENSES_PER_CALL) },
        agentId,
      );
      if (!answer.ok) {
        log(
          `Team expenses: the server did not book them (${String(answer.status)}: ${JSON.stringify(answer.body).slice(0, 300)}).`,
        );
        return;
      }
      const result = answerSchema.parse(answer.body);
      booked += result.booked;
      for (const key of result.unknownTeamSessions) unknown.add(key);
    }
    log(
      `Team expenses: sent ${String(entries.length)}, newly booked ${String(booked)}.${unknown.size === 0 ? "" : ` Not booked, because the server has no such session: ${[...unknown].join(", ")}.`}`,
    );
  } catch (error) {
    log(
      `Team expenses: could not be sent (${error instanceof Error ? error.message : String(error)}).`,
    );
  }
}
