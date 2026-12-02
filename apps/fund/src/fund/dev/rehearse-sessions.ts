import { z } from "zod";

const MARK = "[Rehearsal, no model]";

export interface Answer {
  status: number;
  body: unknown;
}

export const openedSchema = z.object({
  meeting: z.object({ id: z.string(), key: z.string(), date: z.string() }),
  resumed: z.boolean(),
  team: z.array(z.object({ role: z.string() })),
});

type Call = (
  tool: string,
  body: unknown,
  seat: string,
  options?: { at?: Date },
) => Promise<Answer>;

/**
 * The rehearsal after its first session has ended: the buy whose last day
 * was the session's date reads as expired on `nextDay`, with nothing
 * written; a second session on the same date begins later that day, is cut
 * off, and is carried on by the next start, on `nextDay`, on its own date.
 */
export async function rehearseSessions({
  call,
  ok,
  failures,
  session,
  roster,
  date,
  meetingId,
  lapsingId,
  laterThatDay,
  nextDay,
}: {
  call: Call;
  ok: (label: string, answer: Answer) => unknown;
  failures: string[];
  session: { meetingId?: string };
  roster: readonly { id: string; role: string; name: string }[];
  date: string;
  /** The first session of the rehearsal. */
  meetingId: string;
  /** The approved buy whose last day is `date`. */
  lapsingId: string | undefined;
  /** Hours after the first session on `date`, when the server takes the rehearsal's clock. */
  laterThatDay: Date | undefined;
  /** An instant on the day after `date`, when the server takes the rehearsal's clock. */
  nextDay: Date | undefined;
}): Promise<void> {
  const expect = (label: string, holds: boolean, found: string) => {
    if (holds) {
      console.log(`ok       ${label}`);
    } else {
      failures.push(label);
      console.log(`FAILED   ${label}: ${found}`);
    }
  };

  if (lapsingId !== undefined && nextDay !== undefined) {
    const later = { at: nextDay };
    const order = z
      .object({
        orders: z.array(z.object({ id: z.string(), status: z.string() })),
      })
      .parse((await call("get_orders", {}, "pm", later)).body)
      .orders.find((given) => given.id === lapsingId);
    const lines = z
      .object({
        entries: z.array(
          z.object({ orderId: z.string().nullable(), kind: z.string() }),
        ),
      })
      .parse((await call("get_trade_log", {}, "pm", later)).body)
      .entries.filter((entry) => entry.orderId === lapsingId);
    expect(
      `on the next day the buy whose last day was ${date} reads as expired, in get_orders and in the trade log`,
      order?.status === "expired" &&
        lines.some((line) => line.kind === "expired"),
      `${order?.status ?? "missing"} (${lines.map((line) => line.kind).join(", ")})`,
    );
  }

  const start = async (label: string, at: Date | undefined) => {
    session.meetingId = undefined;
    const answer = openedSchema.safeParse(
      ok(label, await call("open_meeting", { roster }, "pm", { at })),
    );
    if (answer.success) session.meetingId = answer.data.meeting.id;
    return answer.data;
  };
  const end = async (label: string) =>
    ok(label, await call("close_meeting", { minutes: null }, "pm"));

  const second = await start("a second session on the same date", laterThatDay);
  expect(
    `it begins a new session, ${date}-2`,
    second?.resumed === false &&
      second.meeting.id !== meetingId &&
      second.meeting.key === `${date}-2`,
    JSON.stringify(second?.meeting),
  );
  ok(
    "interrupt_meeting (the session is cut off)",
    await call(
      "interrupt_meeting",
      { note: `${MARK} Cut off on purpose.` },
      "pm",
    ),
  );
  const carried = await start("the next start, on the next day", nextDay);
  expect(
    "it carries the cut-off session on, on its own date",
    carried?.resumed === true &&
      carried.meeting.id === second?.meeting.id &&
      carried.meeting.date === date,
    JSON.stringify(carried?.meeting),
  );
  await end("close_meeting with no minutes");
}
