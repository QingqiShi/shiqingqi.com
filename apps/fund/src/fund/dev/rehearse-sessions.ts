import { z } from "zod";

const MARK = "[Rehearsal, no model]";

export interface Answer {
  status: number;
  body: unknown;
}

export const openedSchema = z.object({
  teamSession: z.object({ id: z.string(), key: z.string(), date: z.string() }),
  resumed: z.boolean(),
  team: z.array(z.object({ role: z.string() })),
});

type Call = (
  tool: string,
  body: unknown,
  agent: string,
  options?: { at?: Date },
) => Promise<Answer>;

/**
 * The rest of the rehearsal, after its first session has ended. It checks
 * that the buy whose last day was the session's date reads as expired on
 * `nextDay`, without anything being written. Then it begins a second session
 * later on the same date and interrupts it. The next start, on `nextDay`,
 * resumes that session, and the resumed session keeps its own date.
 */
export async function rehearseSessions({
  call,
  ok,
  failures,
  session,
  roster,
  date,
  teamSessionId,
  lapsingId,
  laterThatDay,
  nextDay,
}: {
  call: Call;
  ok: (label: string, answer: Answer) => unknown;
  failures: string[];
  session: { teamSessionId?: string };
  roster: readonly { id: string; role: string; name: string }[];
  date: string;
  /** The first session of the rehearsal. */
  teamSessionId: string;
  /** The approved buy whose last day is `date`. */
  lapsingId: string | undefined;
  /** An instant on `date` after the first session. Set only when the server takes the rehearsal's clock. */
  laterThatDay: Date | undefined;
  /** An instant on the day after `date`. Set only when the server takes the rehearsal's clock. */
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
    session.teamSessionId = undefined;
    const answer = openedSchema.safeParse(
      ok(label, await call("open_team_session", { roster }, "pm", { at })),
    );
    if (answer.success) session.teamSessionId = answer.data.teamSession.id;
    return answer.data;
  };
  const end = async (label: string) =>
    ok(label, await call("close_team_session", { minutes: null }, "pm"));

  const second = await start("a second session on the same date", laterThatDay);
  expect(
    `it begins a new session, ${date}-2`,
    second?.resumed === false &&
      second.teamSession.id !== teamSessionId &&
      second.teamSession.key === `${date}-2`,
    JSON.stringify(second?.teamSession),
  );
  ok(
    "interrupt_team_session (the session is interrupted)",
    await call(
      "interrupt_team_session",
      { note: `${MARK} Interrupted on purpose.` },
      "pm",
    ),
  );
  const carried = await start("the next start, on the next day", nextDay);
  expect(
    "it resumes the interrupted session, on its own date",
    carried?.resumed === true &&
      carried.teamSession.id === second?.teamSession.id &&
      carried.teamSession.date === date,
    JSON.stringify(carried?.teamSession),
  );
  await end("close_team_session with no minutes");
}
