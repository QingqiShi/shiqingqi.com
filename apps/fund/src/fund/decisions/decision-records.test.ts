import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { fills, instruments } from "../fund-schema.ts";
import { bookSymbols } from "../market/book-symbols.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { TeamSession } from "../types.ts";

const SECRET = "test-runner-secret";
/** Wednesday 10 June 2026, after the close in New York. */
const WEDNESDAY = new Date("2026-06-10T22:00:00Z");

let db: TestDb;
let clock: Date;
let session: TeamSession;
const provider = fakeMarketProvider({
  closes: {
    ACME: [
      ["2026-06-09", 48],
      ["2026-06-10", 50],
    ],
    GLOBX: [
      ["2026-06-09", 21],
      ["2026-06-10", 20],
    ],
  },
});

async function call(
  tool: string,
  input: unknown,
  agent: "pm" | "analyst-tech" = "pm",
) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.agent]: agent,
        [RUNNER_HEADERS.teamSession]: session.id,
        [RUNNER_HEADERS.request]: crypto.randomUUID(),
      },
      body: JSON.stringify(input),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      language: "en",
      now: () => clock,
    },
  );
  const body: unknown = await response.json();
  return { status: response.status, body };
}

function aCase(
  symbol: string,
  decision: "own" | "watch" | "pass",
  extra: Record<string, unknown> = {},
) {
  return {
    symbol,
    decision,
    marketBelieves: `The market believes ${symbol}'s orders peaked this year.`,
    whyWrong: "Signed contracts already cover next year's output.",
    edgeKind: "fact",
    proof: "The third-quarter report shows the backlog.",
    proofBy: "2026-11-15",
    wrongIf: [{ condition: "Backlog falls below 2 billion", checkBy: null }],
    scenarios: {
      downside: { price: 40, by: "2027-06-10" },
      base: { price: 60, by: "2027-06-10" },
      upside: { price: 75, by: "2027-06-10" },
    },
    confidence: 0.6,
    mainRisk: "  Chip   Demand ",
    ...(decision === "pass" ? { passReason: "The price already has it." } : {}),
    ...extra,
  };
}

function aView(name: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    title: "Ferries go electric",
    status: "held",
    claim: "Ferry operators replace diesel boats with electric ones by 2030.",
    marketBelieves:
      "Boat builders trade at ten times earnings, as if orders stay flat.",
    chain: [
      {
        step: "Battery packs for boats get cheaper each year.",
        evidence: "A made-up price survey of marine packs.",
        kind: "fact",
      },
      {
        step: "Operators replace boats once the running costs cross.",
        evidence: "Running costs cross by 2028 on the survey's prices.",
        kind: "judgement",
      },
    ],
    weakestLink: { step: 2, why: "Ports may not have the chargers." },
    signals: [
      {
        signal: "Fewer than ten electric ferries ordered",
        checkBy: "2027-03-31",
      },
    ],
    checkOn: "2027-12-31",
    confidence: 0.55,
    counterCase:
      "Diesel boats last thirty years, so no one replaces them early.",
    counterAnswer: "Fuel is half of a ferry's running cost.",
    ...extra,
  };
}

const errorCode = (body: unknown) =>
  z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  await upsertRoster(db, ROSTER, WEDNESDAY);
  clock = WEDNESDAY;
  session = await seed.teamSession(db, "2026-06-10", "open");
  await seed.closes(db, BENCHMARK_SYMBOL, [
    ["2026-06-09", 5000],
    ["2026-06-10", 5100],
  ]);
});

afterEach(async () => {
  await db.close();
});

describe("cases", () => {
  it("stores a case at the latest close and keeps the stock's prices from that date, also after a pass", async () => {
    const written = await call("write_case", aCase("GLOBX", "pass"));
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({
      symbol: "GLOBX",
      version: 1,
      decision: "pass",
      mainRisk: "chip-demand",
      priceAtWriting: 20,
      priceDate: "2026-06-10",
      scenarios: { base: { price: 60, annualisedReturnPct: 200 } },
    });
    expect(await bookSymbols(db)).toContainEqual({
      symbol: "GLOBX",
      since: "2026-06-10",
    });
  });

  it("lets a pass, and only a pass, leave out why the market is wrong", async () => {
    const noEdge = { whyWrong: undefined, edgeKind: undefined };
    const pass = await call("write_case", aCase("GLOBX", "pass", noEdge));
    expect(pass.status).toBe(200);
    expect(pass.body).toMatchObject({ whyWrong: null, edgeKind: null });
    const own = await call("write_case", aCase("ACME", "own", noEdge));
    expect(errorCode(own.body)).toBe("no_edge");
    const half = await call(
      "write_case",
      aCase("ACME", "pass", { edgeKind: undefined }),
    );
    expect(errorCode(half.body)).toBe("edge_half_given");
  });

  it("lets only the portfolio manager write a case", async () => {
    const denied = await call(
      "write_case",
      aCase("ACME", "own"),
      "analyst-tech",
    );
    expect(denied.status).toBe(403);
  });

  it("denies scenarios whose prices do not rise from downside to upside", async () => {
    const denied = await call(
      "write_case",
      aCase("ACME", "own", {
        scenarios: {
          downside: { price: 70, by: "2027-06-10" },
          base: { price: 60, by: "2027-06-10" },
          upside: { price: 75, by: "2027-06-10" },
        },
      }),
    );
    expect(errorCode(denied.body)).toBe("scenario_order");
  });

  it("gives every agent the current case of each stock by decision, with no weight or quantity of the fund", async () => {
    await call("write_case", aCase("ACME", "watch"));
    await call("write_case", aCase("ACME", "own"));
    await call("write_case", aCase("GLOBX", "pass"));
    clock = new Date("2026-06-11T22:00:00Z");
    await seed.closes(db, BENCHMARK_SYMBOL, [["2026-06-11", 5202]]);
    const read = await call("get_cases", {}, "analyst-tech");
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      own: [{ symbol: "ACME", version: 2 }],
      watch: [],
      pass: [
        {
          symbol: "GLOBX",
          returnSinceWrittenPct: 0,
          sp500ReturnSinceWrittenPct: 2,
        },
      ],
    });
    expect(JSON.stringify(read.body)).not.toMatch(/weight|quantity|shares/i);
  });

  it("compares a stock's latest close with the case across a split", async () => {
    await call("write_case", aCase("GLOBX", "pass"));
    clock = new Date("2026-06-11T22:00:00Z");
    await seed.split(db, {
      symbol: "GLOBX",
      date: "2026-06-11",
      numerator: 2,
      denominator: 1,
    });
    await seed.closes(db, "GLOBX", [["2026-06-11", 11]]);
    const read = await call("get_cases", {});
    // 11 after the 2-for-1 split is 22 before it, against 20 at writing.
    expect(read.body).toMatchObject({
      pass: [{ symbol: "GLOBX", returnSinceWrittenPct: 10 }],
    });
  });

  it("scores a version once, and not before its proof date", async () => {
    const written = await call("write_case", aCase("ACME", "own"));
    const { id } = z.object({ id: z.string() }).parse(written.body);
    const score = () =>
      call("score_case", { id, outcome: "right", note: "The backlog grew." });
    expect(errorCode((await score()).body)).toBe("not_due");
    clock = new Date("2026-11-16T15:00:00Z");
    expect((await score()).status).toBe(200);
    expect(errorCode((await score()).body)).toBe("already_scored");
  });
});

describe("the ideal portfolio", () => {
  async function hold(symbol: string, quantity: number, price: number) {
    await db
      .insert(instruments)
      .values({ symbol, kind: "stock", name: symbol })
      .onConflictDoNothing();
    await seed.closes(db, symbol, [["2026-06-10", price]]);
    const order = await seed.order(db, {
      teamSessionId: session.id,
      symbol,
      side: "buy",
      quantity,
      limitPrice: price,
      placedFor: "2026-06-02",
      validUntil: "2026-06-02",
      status: "filled",
    });
    await db.insert(fills).values({
      orderId: order.id,
      symbol,
      side: "buy",
      quantity,
      price,
      fee: 0,
      filledOn: "2026-06-02",
    });
    return order;
  }

  it("takes only stocks whose current case is not a pass, once a session", async () => {
    await call("write_case", aCase("GLOBX", "pass"));
    await call("write_case", aCase("ACME", "own"));
    const write = (symbol: string) =>
      call("write_ideal_portfolio", {
        items: [{ symbol, weight: 0.3 }],
        rationale: "Every stock rests on the case for its own orders.",
      });
    expect(errorCode((await write("GLOBX")).body)).toBe("no_case");
    expect((await write("ACME")).status).toBe(200);
    expect(errorCode((await write("ACME")).body)).toBe("already_written");
  });

  it("needs a resolution for every gap of a share or more between the ideal portfolio and the book", async () => {
    const acmeOrder = await hold("ACME", 100, 50);
    await hold("INITECH", 50, 10);
    await hold("WIDGETCO", 10, 100);
    await call("write_case", aCase("ACME", "own"));
    await call("write_case", aCase("WIDGETCO", "own"));
    await call("write_ideal_portfolio", {
      items: [
        { symbol: "ACME", weight: 0.3 },
        { symbol: "WIDGETCO", weight: 0.042 },
      ],
      rationale: "Every stock rests on the case for its own orders.",
    });
    const acme = { symbol: "ACME", orderId: acmeOrder.id };
    const partial = await call("resolve_differences", { resolutions: [acme] });
    expect(partial.status).toBe(409);
    expect(partial.body).toMatchObject({
      error: {
        code: "differences_unresolved",
        differences: [
          { symbol: "ACME", currentWeight: 0.2, idealWeight: 0.3 },
          { symbol: "INITECH", currentWeight: 0.02, idealWeight: 0 },
        ],
      },
    });
    const nova = {
      symbol: "INITECH",
      reason: "Sell once the lots can be sold.",
      reviewBy: "2026-07-03",
    };
    const resolved = await call("resolve_differences", {
      resolutions: [acme, nova],
    });
    expect(resolved.status).toBe(200);
    expect(
      errorCode(
        (await call("resolve_differences", { resolutions: [acme, nova] })).body,
      ),
    ).toBe("already_resolved");
  });
});

describe("views", () => {
  it("lets a case rest only on views that are held now", async () => {
    await call("write_view", aView("Electric Ferries"));
    await seed.view(db, "port-chargers", { status: "dropped" });
    const restingOn = (views: string[]) =>
      call("write_case", aCase("ACME", "own", { views }));
    expect(errorCode((await restingOn(["harbour-tolls"])).body)).toBe(
      "view_not_held",
    );
    expect(errorCode((await restingOn(["port-chargers"])).body)).toBe(
      "view_not_held",
    );
    const written = await restingOn([" Electric  Ferries "]);
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({ views: ["electric-ferries"] });
  });

  it("needs a title on a view and gives it back with the view", async () => {
    const { title: _, ...untitled } = aView("electric-ferries");
    expect(errorCode((await call("write_view", untitled)).body)).toBe(
      "invalid_input",
    );
    expect(
      errorCode(
        (await call("write_view", aView("electric-ferries", { title: "  " })))
          .body,
      ),
    ).toBe("empty_text");
    await call("write_view", aView("electric-ferries"));
    const read = await call("get_views", {});
    expect(read.body).toMatchObject({
      held: [{ name: "electric-ferries", title: "Ferries go electric" }],
    });
  });

  it("denies a case whose edge is a view when it names no view", async () => {
    const denied = await call(
      "write_case",
      aCase("ACME", "own", { edgeKind: "view" }),
    );
    expect(errorCode(denied.body)).toBe("view_edge_without_view");
  });

  it("counts the weight of a stock whose case names two views in each of them", async () => {
    await call("write_view", aView("electric-ferries"));
    await call("write_view", aView("port-chargers"));
    await call(
      "write_case",
      aCase("ACME", "own", {
        edgeKind: "view",
        views: ["electric-ferries", "port-chargers"],
      }),
    );
    await call(
      "write_case",
      aCase("GLOBX", "own", { views: ["port-chargers"] }),
    );
    const written = await call("write_ideal_portfolio", {
      items: [
        { symbol: "ACME", weight: 0.3 },
        { symbol: "GLOBX", weight: 0.2 },
      ],
      rationale: "Both stocks follow from the ferry views.",
    });
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({
      viewWeights: {
        byView: [
          { view: "port-chargers", weight: 0.5, held: true },
          { view: "electric-ferries", weight: 0.3, held: true },
        ],
        onNoView: 0,
      },
    });
  });

  it("scores a view version once, and not before its check date", async () => {
    const written = await call("write_view", aView("electric-ferries"));
    const { id } = z.object({ id: z.string() }).parse(written.body);
    const score = () =>
      call("score_view", { id, outcome: "wrong", note: "Orders stayed flat." });
    expect(errorCode((await score()).body)).toBe("not_due");
    clock = new Date("2027-12-31T15:00:00Z");
    expect((await score()).status).toBe(200);
    expect(errorCode((await score()).body)).toBe("already_scored");
  });
});
