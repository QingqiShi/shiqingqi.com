import path from "node:path";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { z } from "zod";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { localRunnerSecret } from "#src/db/dev/local-runner-secret.ts";
import { openLocalDb, worktreePort } from "#src/db/dev/open-local-db.ts";
import { RISK_POLICY_PATH, THESIS_PATH } from "../files/check-file-path.ts";
import { addDays } from "../ledger/add-days.ts";
import { benchmarkQuote } from "../market/benchmark-quote.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { marketProviderFor } from "../market/market-provider-for.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { MAX_ANALYSTS } from "../runner/runner-tool-inputs.ts";
import {
  MADE_UP_DEPOSIT,
  putStartingDeposit,
} from "../testing/put-starting-deposit.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import {
  openedSchema,
  rehearseSessions,
  type Answer,
} from "./rehearse-sessions.ts";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");
const APP_PORT_OFFSET = 500;
const MARK = "[Rehearsal, no model]";

const ROSTER = [
  { id: "pm", role: "pm", name: "Portfolio manager" },
  { id: "risk", role: "risk", name: "Risk officer" },
];

const waitingSchema = z.object({
  orders: z.array(z.object({ id: z.string(), symbol: z.string() })),
});

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/**
 * Plays a runner against a running server through the real HTTP interface,
 * with scripted text and no model: on the local server of `pnpm dev`, it
 * first puts a made-up starting deposit into a fund that has none; it
 * starts a session, hires an analyst for
 * `--symbol` (any symbol the market data source knows), fills the team with stand-ins to show that a
 * further hire is denied and dismisses them (on a full team it shows only
 * the denial), writes files, proposes buys of `--symbol` (AAPL by
 * default), shows each denial the server must give, cancels one
 * proposal, and ends the session with an approved buy of `--quantity`
 * shares (1 by default), an approved buy whose last day is the session's
 * date, and one unsigned order, after it dismisses the analyst. An unsigned
 * order of an earlier session still waits at the end, with the new one.
 * Then it reads the lapsing buy as expired on the next day, begins a second
 * session later on the same date, interrupts it and resumes it. A session
 * is dated by the day the server takes as now: with `--date`, the server
 * takes every call as made on the morning of that date in New York (a dev
 * server only), with real time running on; without it, today. It exits with 1 when a denial does not happen or a valid step fails.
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
  const roster = ROSTER;
  const baseUrl =
    values["base-url"] ??
    `http://localhost:${String(worktreePort(APP_PORT_OFFSET))}`;
  const date = values.date ?? exchangeDate(new Date(), MARKET_TIME_ZONE);
  const secret =
    process.env.FUND_RUNNER_SECRET ||
    readNextDevEnv(APP_DIR).FUND_RUNNER_SECRET ||
    localRunnerSecret().secret;
  const failures: string[] = [];
  const session: { teamSessionId?: string } = {};
  const startedAt = Date.now();
  const morning =
    values.date === undefined ? undefined : Date.parse(`${date}T13:00:00Z`);
  const clock = () =>
    morning === undefined
      ? undefined
      : new Date(morning + Date.now() - startedAt);

  async function call(
    tool: string,
    body: unknown,
    agent: string,
    {
      withSecret = secret,
      at = clock(),
    }: { withSecret?: string; at?: Date } = {},
  ): Promise<Answer> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${withSecret}`,
      "Content-Type": "application/json",
      [RUNNER_HEADERS.agent]: agent,
    };
    if (session.teamSessionId) {
      headers[RUNNER_HEADERS.teamSession] = session.teamSessionId;
    }
    if (at !== undefined) headers[RUNNER_HEADERS.clock] = at.toISOString();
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

  function denied(label: string, answer: Answer, code: string): void {
    const error = errorSchema.safeParse(answer.body);
    if (
      answer.status !== 200 &&
      error.success &&
      error.data.error.code === code
    ) {
      console.log(`denied   ${label}\n         ${describe(answer)}`);
      return;
    }
    failures.push(label);
    console.log(
      `FAILED   ${label}: expected the denial ${code}, got ${describe(answer)}`,
    );
  }

  console.log(`Rehearsal of a session of ${date} against ${baseUrl}\n`);

  if (
    values["base-url"] === undefined &&
    readNextDevEnv(APP_DIR).FUND_DATABASE_URL === undefined
  ) {
    const local = await openLocalDb({
      cli: "fund:rehearsal",
      maxConnections: 1,
    });
    try {
      const { deposit, put } = await putStartingDeposit(local.db, {
        date,
        ...MADE_UP_DEPOSIT,
        benchmark: await benchmarkQuote(marketProviderFor(LOCAL_DB_DIR), {
          date,
          now: new Date(),
        }),
      });
      console.log(
        `${put ? "put" : "kept"}     the starting deposit, USD ${String(deposit.amountUsd)} on ${deposit.date}`,
      );
    } finally {
      await local.close();
    }
  }

  const opened = await call("open_team_session", { roster }, "pm");
  if (opened.status !== 200) {
    console.log(`FAILED   open_team_session: ${describe(opened)}`);
    process.exitCode = 1;
    return;
  }
  const started = openedSchema.parse(opened.body);
  if (started.resumed) {
    console.log(
      `FAILED   open_team_session resumed the session ${started.teamSession.key}, which did not end: end it first.`,
    );
    process.exitCode = 1;
    return;
  }
  const teamSessionId = started.teamSession.id;
  session.teamSessionId = teamSessionId;
  console.log(
    `ok       open_team_session (${started.teamSession.key}, ${teamSessionId})`,
  );
  const waitingAtOpen = waitingSchema.parse(
    (await call("get_orders", { status: ["proposed"] }, "pm")).body,
  ).orders;
  for (const order of waitingAtOpen) {
    console.log(
      `         still waiting for a sign-off: ${order.symbol} (${order.id})`,
    );
  }

  const hire = {
    name: `${symbol} Analyst`,
    brief: `${MARK} Cover ${symbol} and its sector, and bring me your best idea.`,
  };
  denied(
    "a hire by an agent that is not the portfolio manager",
    await call("hire_analyst", hire, "risk"),
    "wrong_role",
  );
  const analystsAtOpen = started.team.filter(
    (agent) => agent.role === "analyst",
  ).length;
  let analyst: string | undefined;
  if (analystsAtOpen < MAX_ANALYSTS) {
    const hired = z
      .object({ agent: z.object({ id: z.string() }) })
      .safeParse(ok("hire_analyst", await call("hire_analyst", hire, "pm")));
    if (!hired.success) {
      process.exitCode = 1;
      return;
    }
    analyst = hired.data.agent.id;
    console.log(`         ${hire.name}: ${analyst}`);
  }
  const standIns: string[] = [];
  for (let n = analystsAtOpen + 2; n <= MAX_ANALYSTS; n += 1) {
    const standIn = z.object({ agent: z.object({ id: z.string() }) }).safeParse(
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
    if (standIn.success) standIns.push(standIn.data.agent.id);
  }
  denied(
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
  const researcher = analyst ?? "pm";
  ok(
    `write_file research/${symbol}.md`,
    await call(
      "write_file",
      {
        path: `research/${symbol}.md`,
        content: `# ${symbol}\n\n${MARK} Notes of ${date}.`,
        reason: `${MARK} Research notes.`,
      },
      researcher,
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
      researcher,
    ),
  );
  ok(
    "add_to_message_log",
    await call(
      "add_to_message_log",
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
      (await call("get_bars", { symbols: [symbol], tradingDays: 1 }, "pm"))
        .body,
    );
  const close = bars.bars[symbol].at(-1)?.close;
  if (close === undefined) {
    console.log(`FAILED   get_bars: no close of ${symbol} came back.`);
    process.exitCode = 1;
    return;
  }
  const limit = Math.round(close * 0.97 * 100) / 100;
  const buy = (
    quantity: number,
    limitPrice: number,
    validUntil = addDays(date, 2),
  ) => ({
    symbol,
    side: "buy",
    quantity,
    limitPrice,
    validUntil,
    unfilledPlan: `${MARK} Let it lapse and look again.`,
    rationale: `${MARK} A small first position.`,
  });

  denied(
    "a call with a wrong secret",
    await call("get_status", {}, "pm", { withSecret: "not-the-secret" }),
    "unauthorized",
  );

  const status = z
    .object({ cash: z.number() })
    .parse((await call("get_status", {}, "pm")).body);
  denied(
    "a buy above cash",
    await call(
      "propose_order",
      buy(Math.ceil(status.cash / limit) + 10, limit),
      "pm",
    ),
    "hard_rule",
  );
  denied(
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
    denied(
      "a sign-off by an agent that is not the risk officer",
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
    denied("a second cancel of it", await cancel(), "not_cancellable");
  }
  const lapsing = z
    .object({ id: z.string() })
    .safeParse(
      ok(
        "a buy proposal whose last day is today",
        await call("propose_order", buy(1, limit, date), "pm"),
      ),
    );
  if (lapsing.success) {
    ok(
      "the risk officer's sign-off of it",
      await call(
        "sign_off",
        {
          orderId: lapsing.data.id,
          verdict: "approve",
          note: `${MARK} Within the policy.`,
        },
        "risk",
      ),
    );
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
  if (analyst !== undefined) {
    ok(
      "dismiss_analyst",
      await call(
        "dismiss_analyst",
        { analyst, reason: `${MARK} The sector is covered elsewhere.` },
        "pm",
      ),
    );
    denied(
      "a private message to the analyst who was dismissed",
      await call(
        "add_to_message_log",
        {
          kind: "private_message",
          toAgents: [analyst],
          body: `${MARK} One more thing.`,
        },
        "pm",
      ),
      "agent_dismissed",
    );
  }
  const closed = z
    .object({
      live: z.array(z.object({ id: z.string() })),
      waiting: z.array(z.object({ id: z.string() })),
    })
    .safeParse(
      ok(
        "close_team_session",
        await call(
          "close_team_session",
          {
            minutes: `${MARK} One buy of ${symbol} goes out.`,
            usage: { rehearsal: true },
          },
          "pm",
        ),
      ),
    );
  if (closed.success && closed.data.live.length !== 2) {
    failures.push("two open orders");
    console.log(
      `FAILED   the session should end with exactly two open orders, not ${String(closed.data.live.length)}`,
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
        `FAILED   the session should end with ${String(waitingAtOpen.length + 1)} order(s) waiting for a sign-off, the earlier ones among them, not ${String(closed.data.waiting.length)}`,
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
      (await call("get_orders", { status: ["open"], teamSessionId }, "pm"))
        .body,
    );
  console.log("\nOpen orders of this session:");
  for (const order of live.orders) {
    console.log(
      `  ${order.side} ${String(order.quantity)} ${order.symbol} at $${order.limitPrice.toFixed(2)}, valid until ${order.validUntil}, signed by ${order.signedBy ?? "-"}, estimated commission $${(order.estimatedCommission ?? 0).toFixed(2)}`,
    );
  }
  console.log("");

  await rehearseSessions({
    call,
    ok,
    failures,
    session,
    roster,
    date,
    teamSessionId,
    lapsingId: lapsing.success ? lapsing.data.id : undefined,
    laterThatDay:
      morning === undefined
        ? undefined
        : new Date(morning + 3 * 60 * 60 * 1000 + Date.now() - startedAt),
    nextDay:
      morning === undefined
        ? undefined
        : new Date(
            Date.parse(`${addDays(date, 1)}T13:00:00Z`) +
              Date.now() -
              startedAt,
          ),
  });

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
