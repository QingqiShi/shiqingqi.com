import path from "node:path";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { z } from "zod";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { localRunnerSecret } from "#src/db/dev/local-runner-secret.ts";
import { openLocalDb, worktreePort } from "#src/db/dev/open-local-db.ts";
import { addDays } from "../ledger/add-days.ts";
import { benchmarkQuote } from "../market/benchmark-quote.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { marketProviderFor } from "../market/market-provider-for.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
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

const ROSTER = [{ id: "pm", role: "pm", name: "Portfolio manager" }];

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    breaches: z.array(z.object({ code: z.string() })).optional(),
  }),
});

/**
 * Plays a runner against a running server through the real HTTP interface,
 * with scripted text and no model. In order, it:
 * 1. puts a made-up starting deposit into the local fund when it has none;
 * 2. starts a session with the portfolio manager alone;
 * 3. writes files and a view, and places buys of `--symbol` (AAPL by
 *    default; any symbol that the market data source knows), whose case
 *    rests on the view. It shows each refusal the server must give: a case
 *    that rests on a view not held, a case whose conclusion is too long, a
 *    buy with no case, a new holding with no bear case, a buy above the
 *    purchase limit, a buy above cash and a sell of shares not held. It
 *    edits the conclusion of the case and cancels one order;
 * 4. ends the session with two open buys: one of `--quantity` shares (1
 *    by default), and one whose last day is the session's date;
 * 5. reads that buy as expired the next day, then begins, interrupts and
 *    resumes a second session later on the same date.
 * A session's date is the server's today; with `--date`, a dev server takes
 * every call as made that morning in New York, with real time running on.
 * It exits with 1 when an expected denial does not happen or a step fails.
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

  /** Expects the denial `code`, and for an order the server's check `breach` among the checks it failed. */
  function denied(
    label: string,
    answer: Answer,
    code: string,
    breach?: string,
  ): void {
    const error = errorSchema.safeParse(answer.body);
    if (
      answer.status !== 200 &&
      error.success &&
      error.data.error.code === code &&
      (breach === undefined ||
        (error.data.error.breaches ?? []).some((b) => b.code === breach))
    ) {
      console.log(`denied   ${label}\n         ${describe(answer)}`);
      return;
    }
    failures.push(label);
    console.log(
      `FAILED   ${label}: expected the denial ${breach ?? code}, got ${describe(answer)}`,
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

  ok(
    `refresh_data (${symbol})`,
    await call("refresh_data", { symbols: [symbol] }, "pm"),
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
      "pm",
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
      "pm",
    ),
  );
  ok(
    "add_to_message_log",
    await call(
      "add_to_message_log",
      { kind: "note", body: `${MARK} One idea today.` },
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
  });
  const view = "new-markets";
  ok(
    `write_view ${view}`,
    await call(
      "write_view",
      {
        name: view,
        title: `${MARK} New products bring new revenue`,
        status: "held",
        claim: `${MARK} New products bring a quarter of revenue within three years.`,
        marketBelieves: `${MARK} Prices imply growth at the rate of the economy.`,
        steps: [
          {
            id: "research",
            label: "[no model] Research spending rises",
            area: "Companies",
            step: `${MARK} Research spending rises each year.`,
            evidence: `${MARK} The annual reports.`,
            kind: "fact",
            push: "up",
          },
          {
            id: "new-buyers",
            label: "[no model] New buyers order",
            area: "Customers",
            step: `${MARK} The new products reach new buyers.`,
            evidence: `${MARK} Early orders.`,
            kind: "judgement",
            push: "up",
          },
        ],
        links: [
          {
            from: "research",
            to: "new-buyers",
            how: `${MARK} The spending goes to products for other uses.`,
          },
          {
            from: "new-buyers",
            to: "conclusion",
            how: `${MARK} Their orders are new revenue.`,
          },
        ],
        weakest: {
          step: "new-buyers",
          why: `${MARK} New buyers may not come.`,
        },
        weighing: `${MARK} Nothing keeps the new products from selling.`,
        signals: [
          {
            signal: `${MARK} New product revenue below 5% next year`,
            checkBy: addDays(date, 120),
          },
        ],
        checkOn: addDays(date, 3 * 365),
        confidence: 0.6,
        counterCase: `${MARK} Most launches fail.`,
        counterAnswer: `${MARK} These sell to existing customers.`,
      },
      "pm",
    ),
  );
  const conclusion = `${MARK} The fund owns ${symbol} because its new products reach buyers it never had, and most investors have not noticed yet.`;
  const writeCase = (bear: boolean, sentence = conclusion) =>
    call(
      "write_own_case",
      {
        symbol,
        conclusion: sentence,
        marketBelieves: `${MARK} The market believes ${symbol} has stopped growing.`,
        whyWrong: `${MARK} Its new products are not in the forecasts yet.`,
        edgeKind: "view",
        views: [view],
        proof: `${MARK} The next quarterly report.`,
        proofBy: addDays(date, 90),
        wrongIf: [{ condition: `${MARK} Revenue falls`, checkBy: null }],
        scenarios: {
          downside: { price: close * 0.7, by: addDays(date, 365) },
          base: { price: close * 1.2, by: addDays(date, 365) },
          upside: { price: close * 1.6, by: addDays(date, 365) },
        },
        confidence: 0.6,
        mainRisk: `${MARK} demand`,
        ...(bear
          ? {
              bearCase: `${MARK} Growth slows as the new products replace old ones.`,
              bearAnswer: `${MARK} The new products reach new buyers.`,
            }
          : {}),
      },
      "pm",
    );

  denied(
    "a call with a wrong secret",
    await call("get_status", {}, "pm", { withSecret: "not-the-secret" }),
    "unauthorized",
  );
  denied(
    `a case of ${symbol} that rests on a view not held`,
    await call(
      "write_watch_case",
      {
        symbol,
        conclusion,
        whyWatch: `${MARK} A view that no one wrote.`,
        waitingFor: [
          { condition: `${MARK} The price falls 20%`, checkBy: null },
        ],
        views: ["no-such-view"],
      },
      "pm",
    ),
    "view_not_held",
  );
  denied(
    `a buy of ${symbol} with no case`,
    await call("place_order", buy(buyQuantity, limit), "pm"),
    "order_check",
    "no_own_case",
  );
  denied(
    `a case of ${symbol} whose conclusion is too long`,
    await writeCase(false, conclusion.repeat(2)),
    "conclusion_too_long",
  );
  ok(`write_own_case of ${symbol} with no bear case`, await writeCase(false));
  ok(
    `edit_text of the conclusion of the ${symbol} case`,
    await call(
      "edit_text",
      {
        path: `/stocks/${symbol}`,
        oldText: "have not noticed yet",
        newText: "have not noticed",
      },
      "pm",
    ),
  );
  denied(
    `a buy of ${symbol}, a new holding whose case has no bear case`,
    await call("place_order", buy(buyQuantity, limit), "pm"),
    "order_check",
    "no_bear_case",
  );
  const withBear = await writeCase(true);
  ok(`write_own_case of ${symbol} with a bear case and its answer`, withBear);
  if (withBear.status !== 200) {
    process.exitCode = 1;
    return;
  }

  const scoreboard = z
    .object({
      fund: z.object({ netValue: z.number() }),
      purchaseLimit: z.object({ limitPct: z.number() }),
    })
    .safeParse((await call("get_scoreboard", {}, "pm")).body);
  const status = z
    .object({ cash: z.number() })
    .parse((await call("get_status", {}, "pm")).body);
  if (scoreboard.success) {
    const { fund, purchaseLimit } = scoreboard.data;
    // The limit is of the net asset value, which the team's expenses do not lower, so the buy is sized a tenth above it.
    const aboveLimit = (fund.netValue * purchaseLimit.limitPct * 1.1) / 100;
    denied(
      "a buy above the purchase limit",
      await call(
        "place_order",
        buy(Math.ceil(aboveLimit / limit), limit),
        "pm",
      ),
      "order_check",
      "above_purchase_limit",
    );
  } else {
    failures.push("get_scoreboard");
    console.log(
      `FAILED   get_scoreboard gave no net value or purchase limit: ${scoreboard.error.message.slice(0, 300)}`,
    );
  }
  denied(
    "a buy above cash",
    await call(
      "place_order",
      buy(Math.ceil(status.cash / limit) + 10, limit),
      "pm",
    ),
    "order_check",
    "insufficient_cash",
  );
  denied(
    "a sell of shares not held",
    await call("place_order", { ...buy(1_000_000, limit), side: "sell" }, "pm"),
    "order_check",
    "shares_not_sellable",
  );

  const placedSchema = z.object({ id: z.string(), status: z.string() });
  const placed = placedSchema.safeParse(
    ok(
      `a buy of ${String(buyQuantity)}`,
      await call("place_order", buy(buyQuantity, limit), "pm"),
    ),
  );
  if (placed.success && placed.data.status !== "open") {
    failures.push("a placed buy is open");
    console.log(
      `FAILED   a buy that passes the checks should be open at once, not ${placed.data.status}`,
    );
  }
  const cancelled = placedSchema.safeParse(
    ok("a buy to cancel", await call("place_order", buy(1, limit), "pm")),
  );
  if (cancelled.success) {
    const cancel = () =>
      call(
        "cancel_order",
        { orderId: cancelled.data.id, reason: `${MARK} Changed my mind.` },
        "pm",
      );
    ok("cancel_order of today's buy", await cancel());
    denied("a second cancel of it", await cancel(), "not_cancellable");
  }
  const lapsing = placedSchema.safeParse(
    ok(
      "a buy whose last day is today",
      await call("place_order", buy(1, limit, date), "pm"),
    ),
  );
  ok("get_status", await call("get_status", {}, "pm"));
  const closed = z
    .object({
      live: z.array(z.object({ id: z.string() })),
      cancelled: z.array(z.object({ id: z.string() })),
    })
    .safeParse(
      ok(
        "close_team_session",
        await call("close_team_session", { usage: { rehearsal: true } }, "pm"),
      ),
    );
  if (closed.success && closed.data.live.length !== 2) {
    failures.push("two open orders");
    console.log(
      `FAILED   the session should end with exactly two open orders, not ${String(closed.data.live.length)}`,
    );
  }
  if (closed.success && closed.data.cancelled.length !== 1) {
    failures.push("one cancelled order");
    console.log(
      `FAILED   the session should end with one cancelled order, not ${String(closed.data.cancelled.length)}`,
    );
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
      `  ${order.side} ${String(order.quantity)} ${order.symbol} at $${order.limitPrice.toFixed(2)}, valid until ${order.validUntil}, estimated commission $${(order.estimatedCommission ?? 0).toFixed(2)}`,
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
