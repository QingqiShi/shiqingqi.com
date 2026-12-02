import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import {
  appEnv,
  localBaseUrl,
  PlatformClient,
  runnerSecret,
} from "../platform-client.ts";
import { fixedSeat, FIXED_SEATS } from "../roster.ts";
import { teamFolders } from "../team-folders.ts";
import { timelineFile, timelineLineSchema } from "../timeline.ts";

const meetingsSchema = z.object({
  meetings: z.array(
    z.object({ id: z.string(), key: z.string(), date: z.string() }),
  ),
});
const recordSchema = z.object({
  meeting: z.object({
    id: z.string(),
    date: z.string(),
    status: z.string(),
    minutes: z.string().nullable(),
  }),
  entries: z.array(
    z.object({
      position: z.number(),
      seat: z.string(),
      kind: z.string(),
      toSeats: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
  seats: z.array(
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

/** Who an order waits on after an action of the timeline. */
const WAITS_ON: Record<string, string> = {
  proposed: "risk",
  approved: "no one: it went to the market when it was approved",
  vetoed: "no one",
  cancelled: "no one",
};

/**
 * Writes one JSON file for a replay of a session: the lines of its
 * timeline as they were written, its record entries, the roster, and each
 * order proposed in it in one line. The session is named as in the runner's
 * files: its date, or `<date>-2`, `<date>-3`… for a later session of the
 * date. Usage:
 * `pnpm exec tsx src/team/dev/read-timeline.ts <session> <output.json>`.
 * It reads the record through the platform's runner route with the runner
 * secret, which stays in this process, and prints only counts.
 */
async function main() {
  const [key, output] = process.argv.slice(2).filter((arg) => arg !== "--");
  if (!key || !output) {
    throw new Error(
      "Usage: pnpm exec tsx src/team/dev/read-timeline.ts <YYYY-MM-DD[-n]> <output.json>",
    );
  }
  const env = appEnv();
  const platform = new PlatformClient(localBaseUrl(), runnerSecret(env));
  const pm = fixedSeat("pm");
  const meeting = meetingsSchema
    .parse(await platform.must("list_meetings", {}, pm.id))
    .meetings.find((candidate) => candidate.key === key);
  if (meeting === undefined) throw new Error(`There is no session ${key}.`);
  const record = recordSchema.parse(
    await platform.must("read_record", { meetingId: meeting.id }, pm.id),
  );
  const orders = ordersSchema
    .parse(await platform.must("get_orders", { meetingId: meeting.id }, pm.id))
    .orders.map((order) => ({
      id: order.id,
      text: `${order.side.toUpperCase()} ${String(order.quantity)} ${order.symbol} at ${order.limitPrice.toFixed(2)} limit`,
      status: order.status,
      signedBy: order.signedBy,
    }));
  const file = timelineFile(teamFolders(env), key);
  const timeline = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => timelineLineSchema.parse(JSON.parse(line)))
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
  // The fixed seats by the names the seats see; an analyst by the name the
  // portfolio manager gave.
  const roster = [
    ...FIXED_SEATS.map(({ id, name, role }) => ({ id, name, role })),
    ...record.seats.filter(
      (seat) => !FIXED_SEATS.some((fixed) => fixed.id === seat.id),
    ),
  ];
  writeFileSync(
    output,
    `${JSON.stringify(
      {
        date: meeting.date,
        session: key,
        meeting: {
          id: record.meeting.id,
          status: record.meeting.status,
          minutes: record.meeting.minutes,
        },
        roster,
        entries: record.entries.map((entry) => ({
          position: entry.position,
          seat: entry.seat,
          kind: entry.kind,
          to: entry.toEveryone ? "everyone" : entry.toSeats,
          body: entry.body,
          at: entry.createdAt,
        })),
        orders,
        timeline,
      },
      null,
      1,
    )}\n`,
  );
  console.log(
    `${String(timeline.length)} timeline lines, ${String(record.entries.length)} record entries, ${String(orders.length)} orders, ${String(roster.length)} seats.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
