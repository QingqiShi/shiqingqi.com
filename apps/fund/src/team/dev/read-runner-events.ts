import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { FIXED_AGENTS, pmAgent } from "../roster.ts";
import { runnerEventsFile, runnerEventLineSchema } from "../runner-events.ts";
import {
  appEnv,
  localBaseUrl,
  ServerClient,
  runnerSecret,
} from "../server-client.ts";
import { teamFolders } from "../team-folders.ts";

const teamSessionsSchema = z.object({
  teamSessions: z.array(
    z.object({ id: z.string(), key: z.string(), date: z.string() }),
  ),
});
const messageLogSchema = z.object({
  teamSession: z.object({
    id: z.string(),
    date: z.string(),
    status: z.string(),
    minutes: z.string().nullable(),
  }),
  entries: z.array(
    z.object({
      position: z.number(),
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
  agents: z.array(
    z.object({ id: z.string(), role: z.string(), name: z.string() }),
  ),
});
const ordersSchema = z.object({
  orders: z.array(
    z
      .object({
        id: z.string(),
        symbol: z.string(),
        side: z.string(),
        quantity: z.number(),
        limitPrice: z.number(),
        status: z.string(),
        signedBy: z.string().nullable(),
      })
      .loose(),
  ),
});

/** Who an order waits on after each action in the runner events. Sessions of the former team also have the actions of the sign-off. */
const WAITS_ON: Record<string, string> = {
  placed: "no one: it went to the trading desk when it was placed",
  proposed: "risk",
  approved: "no one: it went to the market when it was approved",
  vetoed: "no one",
  cancelled: "no one",
};

/**
 * Writes one JSON file for replaying a team session. It holds the lines of
 * the team session's runner events as they were written, its message log
 * entries, the roster, and one line for each order placed in it. The team
 * session is named as in the runner's files: by its date, or `<date>-2`,
 * `<date>-3` and so on for a later team session on the same date. Usage:
 * `pnpm exec tsx src/team/dev/read-runner-events.ts <session> <output.json>`.
 * It reads the message log through the server's runner route with the
 * runner secret, which stays in this process. It prints only counts.
 */
async function main() {
  const [key, output] = process.argv.slice(2).filter((arg) => arg !== "--");
  if (!key || !output) {
    throw new Error(
      "Usage: pnpm exec tsx src/team/dev/read-runner-events.ts <YYYY-MM-DD[-n]> <output.json>",
    );
  }
  const env = appEnv();
  const server = new ServerClient(localBaseUrl(), runnerSecret(env));
  const pm = pmAgent();
  const teamSession = teamSessionsSchema
    .parse(await server.must("list_team_sessions", {}, pm.id))
    .teamSessions.find((candidate) => candidate.key === key);
  if (teamSession === undefined)
    throw new Error(`There is no team session ${key}.`);
  const messageLog = messageLogSchema.parse(
    await server.must(
      "read_message_log",
      { teamSessionId: teamSession.id },
      pm.id,
    ),
  );
  const orders = ordersSchema
    .parse(
      await server.must("get_orders", { teamSessionId: teamSession.id }, pm.id),
    )
    .orders.map((order) => ({
      id: order.id,
      text: `${order.side.toUpperCase()} ${String(order.quantity)} ${order.symbol} at ${order.limitPrice.toFixed(2)} limit`,
      status: order.status,
      signedBy: order.signedBy,
    }));
  const file = runnerEventsFile(teamFolders(env), key);
  const events = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => runnerEventLineSchema.parse(JSON.parse(line)))
        .map((line) => {
          if (line.event !== "order") return line;
          const action = String(line.action);
          return {
            ...line,
            waitsOn: WAITS_ON[action] ?? "no one",
            text: orders.find((order) => order.id === line.order)?.text,
          };
        })
    : [];
  // The portfolio manager under the name that it sees; each agent of the
  // former team under the name that the site shows.
  const roster = [
    ...FIXED_AGENTS.map(({ id, name, role }) => ({ id, name, role })),
    ...messageLog.agents.filter(
      (agent) => !FIXED_AGENTS.some((fixed) => fixed.id === agent.id),
    ),
  ];
  writeFileSync(
    output,
    `${JSON.stringify(
      {
        date: teamSession.date,
        session: key,
        teamSession: {
          id: messageLog.teamSession.id,
          status: messageLog.teamSession.status,
          minutes: messageLog.teamSession.minutes,
        },
        roster,
        entries: messageLog.entries.map((entry) => ({
          position: entry.position,
          agent: entry.agent,
          kind: entry.kind,
          to: entry.toEveryone ? "everyone" : entry.toAgents,
          body: entry.body,
          at: entry.createdAt,
        })),
        orders,
        runnerEvents: events,
      },
      null,
      1,
    )}\n`,
  );
  console.log(
    `${String(events.length)} runner events, ${String(messageLog.entries.length)} message log entries, ${String(orders.length)} orders, ${String(roster.length)} agents.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
