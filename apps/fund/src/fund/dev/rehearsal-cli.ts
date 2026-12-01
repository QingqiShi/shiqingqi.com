import path from "node:path";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { z } from "zod";
import { localRunnerSecret } from "#src/db/dev/local-runner-secret.ts";
import { worktreePort } from "#src/db/dev/open-local-db.ts";
import { RISK_POLICY_PATH, THESIS_PATH } from "../files/check-file-path.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { addDays } from "../ledger/add-days.ts";
import { addSessions } from "../market/add-sessions.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { UNIVERSE } from "../market/universe.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { MAX_ANALYSTS } from "../runner/runner-tool-inputs.ts";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");
const APP_PORT_OFFSET = 500;
const MARK = "[Rehearsal, no model]";

const ROSTER = [
  { id: "pm", role: "pm", name: "Portfolio manager" },
  { id: "risk", role: "risk", name: "Risk officer" },
];

interface Answer {
  status: number;
  body: unknown;
}

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/**
 * Plays a runner against a running server through the real HTTP interface,
 * with canned text and no model: it opens a meeting, hires an analyst for
 * the sector of `--symbol`, fills the team with stand-ins to show that a
 * further hire is refused and lets them go, writes files, proposes
 * buys of `--symbol` (AAPL by default), shows each refusal the platform must
 * give, cancels one proposal, and closes with one approved buy of
 * `--quantity` shares (1 by default) and one unsigned order, after it lets
 * the analyst go. An unsigned order of an earlier day still waits at the
 * close, with the new one. It exits with 1 when a refusal does not happen
 * or a valid step fails.
 */
async function main() {
  const values = readCliOptions({
    "base-url": { type: "string" },
    date: { type: "string" },
    symbol: { type: "string" },
    quantity: { type: "string" },
  });
  const symbol = (values.symbol ?? "AAPL").toUpperCase();
  const buyQuantity = Number(values.quantity ?? "1");
  if (!Number.isInteger(buyQuantity) || buyQuantity < 1) {
    console.log("--quantity must be a whole number of at least 1.");
    process.exitCode = 1;
    return;
  }
  const stock = UNIVERSE.find((entry) => entry.symbol === symbol);
  if (stock === undefined) {
    console.log(
      `${symbol} is not a stock of the starting list of the universe (universe.json).`,
    );
    process.exitCode = 1;
    return;
  }
  const roster = ROSTER;
  const baseUrl =
    values["base-url"] ??
    `http://localhost:${String(worktreePort(APP_PORT_OFFSET))}`;
  const date =
    values.date ??
    addSessions(addDays(exchangeDate(new Date(), MARKET_TIME_ZONE), -1), 1);
  const secret =
    process.env.FUND_RUNNER_SECRET ||
    readNextDevEnv(APP_DIR).FUND_RUNNER_SECRET ||
    localRunnerSecret().secret;
  const failures: string[] = [];
  const session: { meetingId?: string } = {};

  async function call(
    tool: string,
    body: unknown,
    seat: string,
    { withSecret = secret }: { withSecret?: string } = {},
  ): Promise<Answer> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${withSecret}`,
      "Content-Type": "application/json",
      [RUNNER_HEADERS.seat]: seat,
    };
    if (session.meetingId) {
      headers[RUNNER_HEADERS.meeting] = session.meetingId;
    }
    const response = await fetch(`${baseUrl}/api/runner/${tool}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // A body that is not JSON is shown as text.
    }
    return { status: response.status, body: parsed };
  }

  function describe(answer: Answer): string {
    const error = errorSchema.safeParse(answer.body);
    return error.success
      ? `${String(answer.status)} ${error.data.error.code}: ${error.data.error.message}`
      : `${String(answer.status)} ${JSON.stringify(answer.body).slice(0, 300)}`;
  }

  function ok(label: string, answer: Answer): unknown {
    if (answer.status === 200) {
      console.log(`ok       ${label}`);
    } else {
      failures.push(label);
      console.log(`FAILED   ${label}: ${describe(answer)}`);
    }
    return answer.body;
  }

  function refused(label: string, answer: Answer, code: string): void {
    const error = errorSchema.safeParse(answer.body);
    if (
      answer.status !== 200 &&
      error.success &&
      error.data.error.code === code
    ) {
      console.log(`refused  ${label}\n         ${describe(answer)}`);
      return;
    }
    failures.push(label);
    console.log(
      `FAILED   ${label}: expected the refusal ${code}, got ${describe(answer)}`,
    );
  }

  console.log(`Rehearsal of the meeting of ${date} against ${baseUrl}\n`);

  let opened = await call("open_meeting", { date, roster }, "pm");
  const openError = errorSchema.safeParse(opened.body);
  if (openError.success && openError.data.error.code === "no_fx_rate") {
    ok(
      "refresh_data (the book: the benchmark and GBPUSD)",
      await call("refresh_data", {}, "pm"),
    );
    opened = await call("open_meeting", { date, roster }, "pm");
  }
  if (opened.status !== 200) {
    console.log(`FAILED   open_meeting: ${describe(opened)}`);
    console.log(
      "A closed meeting cannot run again: pass --date with a later date.",
    );
    process.exitCode = 1;
    return;
  }
  const meetingId = z
    .object({ meeting: z.object({ id: z.string() }) })
    .parse(opened.body).meeting.id;
  session.meetingId = meetingId;
  console.log(`ok       open_meeting (${meetingId})`);
  const fetchFailures = z
    .object({ fetchFailures: z.array(z.object({ note: z.string() })) })
    .safeParse(opened.body);
  for (const failure of fetchFailures.data?.fetchFailures ?? []) {
    console.log(`         ${failure.note}`);
  }
  const waitingAtOpen = z
    .object({
      waitingOrders: z.array(
        z.object({
          id: z.string(),
          symbol: z.string(),
          proposedOn: z.string(),
        }),
      ),
    })
    .parse(opened.body).waitingOrders;
  for (const order of waitingAtOpen) {
    console.log(
      `         still waiting for a sign-off: ${order.symbol} (${order.id}), proposed on ${order.proposedOn}`,
    );
  }

  const hire = {
    name: `${stock.sector ?? "Generalist"} Analyst`,
    brief: `${MARK} Cover ${symbol} and its sector, and bring me your best idea.`,
  };
  refused(
    "a hire by a seat that is not the portfolio manager",
    await call("hire_analyst", hire, "risk"),
    "wrong_role",
  );
  const hired = z
    .object({ seat: z.object({ id: z.string() }) })
    .safeParse(ok("hire_analyst", await call("hire_analyst", hire, "pm")));
  if (!hired.success) {
    process.exitCode = 1;
    return;
  }
  const analyst = hired.data.seat.id;
  console.log(`         ${hire.name}: ${analyst}`);

  const analystsAtOpen = z
    .object({ team: z.array(z.object({ role: z.string() })) })
    .parse(opened.body)
    .team.filter((member) => member.role === "analyst").length;
  const standIns: string[] = [];
  for (let n = analystsAtOpen + 2; n <= MAX_ANALYSTS; n += 1) {
    const standIn = z.object({ seat: z.object({ id: z.string() }) }).safeParse(
      ok(
        `hire_analyst, stand-in ${String(n)} of ${String(MAX_ANALYSTS)}`,
        await call(
          "hire_analyst",
          {
            name: `Stand-in Analyst ${String(n)}`,
            brief: `${MARK} Fills the team to its limit.`,
          },
          "pm",
        ),
      ),
    );
    if (standIn.success) standIns.push(standIn.data.seat.id);
  }
  refused(
    `a hire while the team has ${String(MAX_ANALYSTS)} analysts`,
    await call("hire_analyst", hire, "pm"),
    "team_full",
  );
  for (const standIn of standIns) {
    ok(
      `dismiss_analyst ${standIn}`,
      await call(
        "dismiss_analyst",
        { analyst: standIn, reason: `${MARK} The limit is shown.` },
        "pm",
      ),
    );
  }

  ok(
    `refresh_data (${symbol})`,
    await call("refresh_data", { symbols: [symbol] }, "pm"),
  );

  ok(
    `write_file ${THESIS_PATH}`,
    await call(
      "write_file",
      {
        path: THESIS_PATH,
        content: `# Investment thesis\n\n${MARK} Own a few durable businesses bought below their worth. Written on ${date}.`,
        reason: `${MARK} The first version of the thesis.`,
      },
      "pm",
    ),
  );
  ok(
    `write_file ${RISK_POLICY_PATH}`,
    await call(
      "write_file",
      {
        path: RISK_POLICY_PATH,
        content: `# Risk policy\n\n${MARK} No stock above 10% of NAV. Written on ${date}.`,
        reason: `${MARK} The first version of the policy.`,
      },
      "risk",
    ),
  );
  ok(
    `write_file research/${symbol}.md`,
    await call(
      "write_file",
      {
        path: `research/${symbol}.md`,
        content: `# ${symbol}\n\n${MARK} Notes of ${date}.`,
        reason: `${MARK} Research notes.`,
      },
      analyst,
    ),
  );
  ok(
    "set_reminder",
    await call(
      "set_reminder",
      {
        dueOn: addDays(date, 1),
        body: `${MARK} Check whether the ${symbol} limit was reached.`,
      },
      analyst,
    ),
  );
  ok(
    "add_to_record",
    await call(
      "add_to_record",
      { kind: "statement", body: `${MARK} Good morning. One idea today.` },
      "pm",
    ),
  );

  const bars = z
    .object({
      bars: z.object({
        [symbol]: z.array(z.object({ close: z.number() })),
      }),
    })
    .parse(
      (await call("get_bars", { symbols: [symbol], sessions: 1 }, "pm")).body,
    );
  const close = bars.bars[symbol].at(-1)?.close;
  if (close === undefined) {
    console.log(`FAILED   get_bars: no close of ${symbol} is stored.`);
    process.exitCode = 1;
    return;
  }
  const limit = Math.round(close * 0.97 * 100) / 100;
  const buy = (quantity: number, limitPrice: number) => ({
    symbol,
    side: "buy",
    quantity,
    limitPrice,
    validUntil: addDays(date, 2),
    unfilledPlan: `${MARK} Let it lapse and look again.`,
    rationale: `${MARK} A small first position.`,
  });

  refused(
    "a call with a wrong secret",
    await call("get_status", {}, "pm", { withSecret: "not-the-secret" }),
    "unauthorized",
  );

  const status = z
    .object({ cash: z.number() })
    .parse((await call("get_status", {}, "pm")).body);
  refused(
    "a buy above cash",
    await call(
      "propose_order",
      buy(Math.ceil(status.cash / limit) + 10, limit),
      "pm",
    ),
    "hard_rule",
  );
  refused(
    "a sell of shares not held",
    await call(
      "propose_order",
      { ...buy(1_000_000, limit), side: "sell" },
      "pm",
    ),
    "hard_rule",
  );

  const proposal = z
    .object({ id: z.string() })
    .safeParse(
      ok(
        `a buy proposal of ${String(buyQuantity)}`,
        await call("propose_order", buy(buyQuantity, limit), "pm"),
      ),
    );
  if (proposal.success) {
    refused(
      "a sign-off by a seat that is not the risk officer",
      await call(
        "sign_off",
        { orderId: proposal.data.id, verdict: "approve" },
        "pm",
      ),
      "wrong_role",
    );
    ok(
      "the risk officer's sign-off",
      await call(
        "sign_off",
        {
          orderId: proposal.data.id,
          verdict: "approve",
          note: `${MARK} Within the policy.`,
        },
        "risk",
      ),
    );
  }
  const cancelled = z
    .object({ id: z.string() })
    .safeParse(
      ok(
        "a buy proposal to cancel",
        await call("propose_order", buy(1, limit), "pm"),
      ),
    );
  if (cancelled.success) {
    const cancel = () =>
      call(
        "cancel_order",
        { orderId: cancelled.data.id, reason: `${MARK} Changed my mind.` },
        "pm",
      );
    ok("cancel_order of today's proposal", await cancel());
    refused("a second cancel of it", await cancel(), "not_cancellable");
  }
  ok("get_status", await call("get_status", {}, "risk"));
  ok(
    "a second buy proposal, left unsigned",
    await call(
      "propose_order",
      buy(1, Math.round(close * 0.9 * 100) / 100),
      "pm",
    ),
  );
  ok(
    "dismiss_analyst",
    await call(
      "dismiss_analyst",
      { analyst, reason: `${MARK} The sector is covered elsewhere.` },
      "pm",
    ),
  );
  refused(
    "a message to the analyst who was let go",
    await call(
      "add_to_record",
      {
        kind: "message",
        toSeats: [analyst],
        body: `${MARK} One more thing.`,
      },
      "pm",
    ),
    "seat_dismissed",
  );
  const closed = z
    .object({
      live: z.array(z.object({ id: z.string() })),
      waiting: z.array(z.object({ id: z.string() })),
    })
    .safeParse(
      ok(
        "close_meeting",
        await call(
          "close_meeting",
          {
            minutes: `${MARK} One buy of ${symbol} goes out.`,
            usage: { rehearsal: true },
          },
          "pm",
        ),
      ),
    );
  if (closed.success && closed.data.live.length !== 1) {
    failures.push("one live order");
    console.log(
      `FAILED   the day should end with exactly one live order, not ${String(closed.data.live.length)}`,
    );
  }
  if (closed.success) {
    const waitingIds = new Set(closed.data.waiting.map((order) => order.id));
    if (
      closed.data.waiting.length !== waitingAtOpen.length + 1 ||
      waitingAtOpen.some((order) => !waitingIds.has(order.id))
    ) {
      failures.push("the unsigned orders wait");
      console.log(
        `FAILED   the day should end with ${String(waitingAtOpen.length + 1)} order(s) waiting for a sign-off, the earlier ones among them, not ${String(closed.data.waiting.length)}`,
      );
    } else {
      console.log(
        `ok       ${String(closed.data.waiting.length)} unsigned order(s) still wait for a sign-off`,
      );
    }
  }

  const live = z
    .object({
      orders: z.array(
        z.object({
          symbol: z.string(),
          side: z.string(),
          quantity: z.number(),
          limitPrice: z.number(),
          validUntil: z.string(),
          signedBy: z.string().nullable(),
          estimatedCommission: z.number().nullable(),
        }),
      ),
    })
    .parse(
      (await call("get_orders", { status: ["open"], meetingId }, "pm")).body,
    );
  console.log("\nLive orders of this meeting:");
  for (const order of live.orders) {
    console.log(
      `  ${order.side} ${String(order.quantity)} ${order.symbol} at $${order.limitPrice.toFixed(2)}, valid until ${order.validUntil}, signed by ${order.signedBy ?? "-"}, estimated commission $${(order.estimatedCommission ?? 0).toFixed(2)}`,
    );
  }

  if (failures.length > 0) {
    console.log(
      `\n${String(failures.length)} step(s) failed: ${failures.join("; ")}`,
    );
    process.exitCode = 1;
  } else {
    console.log("\nEvery step did what it should.");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
