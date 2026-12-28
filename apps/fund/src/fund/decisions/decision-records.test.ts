import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { bookSymbols } from "../market/book-symbols.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { CONCLUSION_MAX_CHARACTERS } from "../runner/runner-tool-inputs.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { TeamSession } from "../types.ts";
import { loadScreenCriteria } from "../views/load-screen-criteria.ts";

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
      now: () => clock,
    },
  );
  const body: unknown = await response.json();
  return { status: response.status, body };
}

function ownCase(symbol: string, extra: Record<string, unknown> = {}) {
  return {
    symbol,
    conclusion: `${symbol} has more orders than most investors think.`,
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
    ...extra,
  };
}

function watchCase(symbol: string, extra: Record<string, unknown> = {}) {
  return {
    symbol,
    conclusion: `${symbol} could be worth owning if its new line sells.`,
    whyWatch: `The market prices ${symbol} as if its new line will fail.`,
    waitingFor: [{ condition: "The price falls below 45", checkBy: null }],
    ...extra,
  };
}

function passCase(symbol: string, extra: Record<string, unknown> = {}) {
  return {
    symbol,
    conclusion: `${symbol} is a good business that costs too much.`,
    passReason: "The price already has the new contracts in it.",
    lookAgainIf: ["The price falls below 15"],
    ...extra,
  };
}

function viewStep(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    label: `What ${id} does`,
    area: "Ports",
    step: `What ${id} does, in full.`,
    evidence: "A made-up survey.",
    kind: "fact",
    push: "up",
    ...extra,
  };
}

const viewLink = (from: string, to: string) => ({
  from,
  to,
  how: "Operators follow the running costs.",
});

function aView(name: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    title: "Ferries go electric",
    status: "held",
    claim: "Ferry operators replace diesel boats with electric ones by 2030.",
    marketBelieves:
      "Boat builders trade at ten times earnings, as if orders stay flat.",
    steps: [
      viewStep("battery-prices"),
      viewStep("replacement", { kind: "judgement" }),
      viewStep("grid-limits", { push: "down" }),
    ],
    links: [
      viewLink("battery-prices", "replacement"),
      viewLink("replacement", "conclusion"),
      viewLink("grid-limits", "conclusion"),
    ],
    lines: [
      {
        name: "Savings",
        title: "Electric boats are cheaper to run",
        story: "Batteries cost less each year, so operators change boats.",
        steps: ["battery-prices", "replacement"],
      },
      {
        name: "Chargers",
        title: "Ports are slow to add chargers",
        story: "A port waits years for a stronger grid connection.",
        steps: ["grid-limits"],
      },
    ],
    ifWrong: {
      title: "Operators keep their diesel boats",
      story: "Diesel gets so cheap that the savings are gone.",
      steps: [viewStep("cheap-diesel", { push: "down" })],
      links: [viewLink("cheap-diesel", "conclusion")],
    },
    weakest: { step: "replacement", why: "Ports may not have the chargers." },
    weighing: "Fuel savings outweigh the wait for chargers.",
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
    const written = await call("write_pass_case", passCase("GLOBX"));
    expect(written.status).toBe(200);
    expect(written.body).toMatchObject({
      symbol: "GLOBX",
      version: 1,
      decision: "pass",
      passReason: "The price already has the new contracts in it.",
      lookAgainIf: ["The price falls below 15"],
      priceAtWriting: 20,
      priceDate: "2026-06-10",
    });
    expect(written.body).not.toHaveProperty("marketBelieves");
    expect(await bookSymbols(db)).toContainEqual({
      symbol: "GLOBX",
      since: "2026-06-10",
    });
  });

  it("writes a watch case with scenarios and confidence together or with neither", async () => {
    const bare = await call("write_watch_case", watchCase("ACME"));
    expect(bare.body).toMatchObject({
      decision: "watch",
      scenarios: null,
      confidence: null,
    });
    const scenarios = ownCase("ACME").scenarios;
    const half = await call(
      "write_watch_case",
      watchCase("ACME", { scenarios }),
    );
    expect(errorCode(half.body)).toBe("scenarios_half_given");
    const full = await call(
      "write_watch_case",
      watchCase("ACME", { scenarios, confidence: 0.5 }),
    );
    expect(full.body).toMatchObject({
      version: 2,
      scenarios: { base: { price: 60 } },
      expectedReturn: { pct: 50, by: "2027-06-10", from: "priceAtWriting" },
    });
  });

  it.each([
    ["write_own_case", ownCase],
    ["write_watch_case", watchCase],
    ["write_pass_case", passCase],
  ])(
    "refuses %s with no conclusion, an empty one, or one longer than a sentence",
    async (tool, aCase) => {
      const { conclusion: _, ...without } = aCase("ACME");
      const codeOf = async (input: unknown) =>
        errorCode((await call(tool, input)).body);
      expect(await codeOf(without)).toBe("invalid_input");
      expect(await codeOf(aCase("ACME", { conclusion: " " }))).toBe(
        "empty_text",
      );
      expect(
        await codeOf(
          aCase("ACME", {
            conclusion: "a".repeat(CONCLUSION_MAX_CHARACTERS + 1),
          }),
        ),
      ).toBe("conclusion_too_long");
    },
  );

  it("lets only the portfolio manager write a case", async () => {
    const denied = await call(
      "write_own_case",
      ownCase("ACME"),
      "analyst-tech",
    );
    expect(denied.status).toBe(403);
  });

  it("keeps every version of the screen's conditions, runs the newest, and takes them only from the portfolio manager with a bound on each", async () => {
    const screen = (reason: string, condition: Record<string, unknown>) => ({
      conditions: [{ measure: "return_on_capital_pct", ...condition }],
      movers: { movePct: 7, minMarketValueUsd: 0 },
      reason,
    });
    expect((await call("get_screen", {})).body).toEqual({
      criteria: null,
      lists: null,
    });
    expect(
      (await call("write_screen", screen("[made-up] First.", { above: 20 })))
        .status,
    ).toBe(200);
    clock = new Date(clock.getTime() + 60_000);
    expect(
      (await call("write_screen", screen("[made-up] Second.", { above: 30 })))
        .status,
    ).toBe(200);

    expect((await loadScreenCriteria(db)).map(({ reason }) => reason)).toEqual([
      "[made-up] Second.",
      "[made-up] First.",
    ]);
    expect((await call("get_screen", {})).body).toMatchObject({
      criteria: {
        conditions: [
          { measure: "return_on_capital_pct", above: 30, below: null },
        ],
        reason: "[made-up] Second.",
      },
      lists: { standing: { total: 0 } },
    });
    expect(
      (
        await call(
          "write_screen",
          screen("[made-up] Third.", { above: 40 }),
          "analyst-tech",
        )
      ).status,
    ).toBe(403);
    expect(
      (await call("write_screen", screen("[made-up] Fourth.", {}))).status,
    ).toBe(400);
    expect(await loadScreenCriteria(db)).toHaveLength(2);
  });

  it("denies scenarios whose prices do not rise from downside to upside", async () => {
    const denied = await call(
      "write_own_case",
      ownCase("ACME", {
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
    await call("write_watch_case", watchCase("ACME"));
    await call("write_own_case", ownCase("ACME"));
    await call("write_pass_case", passCase("GLOBX"));
    clock = new Date("2026-06-11T22:00:00Z");
    await seed.closes(db, BENCHMARK_SYMBOL, [["2026-06-11", 5202]]);
    const read = await call("get_cases", {}, "analyst-tech");
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      own: [{ symbol: "ACME", version: 2, mainRisk: "chip-demand" }],
      watch: [],
      pass: [
        {
          symbol: "GLOBX",
          returnPct: 0,
          sp500Pct: 2,
        },
      ],
    });
    expect(JSON.stringify(read.body)).not.toMatch(/weight|quantity|shares/i);
  });

  it("compares a stock's latest close with the case across a split", async () => {
    await call("write_pass_case", passCase("GLOBX"));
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
      pass: [{ symbol: "GLOBX", returnPct: 10 }],
    });
  });

  it("scores a version of a case to own once, and not before its proof date, and no other kind", async () => {
    const written = await call("write_own_case", ownCase("ACME"));
    const watched = await call("write_watch_case", watchCase("GLOBX"));
    const idOf = (body: unknown) => z.object({ id: z.string() }).parse(body).id;
    const score = (id: string) =>
      call("score_case", { id, outcome: "right", note: "The backlog grew." });
    expect(errorCode((await score(idOf(written.body))).body)).toBe("not_due");
    clock = new Date("2026-11-16T15:00:00Z");
    expect((await score(idOf(written.body))).status).toBe(200);
    expect(errorCode((await score(idOf(written.body))).body)).toBe(
      "already_scored",
    );
    expect(errorCode((await score(idOf(watched.body))).body)).toBe(
      "not_own_case",
    );
  });
});

describe("views", () => {
  it("lets a case rest only on views that are held now", async () => {
    await call("write_view", aView("Electric Ferries"));
    await seed.view(db, "port-chargers", { status: "dropped" });
    const restingOn = (views: string[]) =>
      call("write_own_case", ownCase("ACME", { views }));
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

  it("keeps a map with branches and a loop, and names the step or link that breaks one", async () => {
    const view = aView("electric-ferries");
    const loop = viewLink("replacement", "battery-prices");
    const written = await call("write_view", {
      ...view,
      links: [...view.links, loop],
      weakest: {
        step: loop.to,
        from: loop.from,
        why: "Makers may not cut prices.",
      },
    });
    expect(written.body).toMatchObject({
      reasoning: {
        links: [...view.links, loop],
        weakest: { from: "replacement", step: "battery-prices" },
      },
    });

    const refused = async (change: Record<string, unknown>) =>
      JSON.stringify((await call("write_view", { ...view, ...change })).body);
    expect(await refused({ links: view.links.slice(0, 2) })).toContain(
      "do not: grid-limits",
    );
    expect(
      await refused({
        links: [...view.links, viewLink("tides", "conclusion")],
      }),
    ).toContain("names tides");
    expect(
      await refused({
        weakest: { from: "grid-limits", step: "replacement", why: "Unsure." },
      }),
    ).toContain("from grid-limits to replacement");
    expect(
      await refused({
        steps: [
          ...view.steps.slice(0, 2),
          viewStep("grid-limits", { view: "no-such-view" }),
        ],
      }),
    ).toContain("names the view no-such-view");
  });

  it("keeps the lines of a map, and refuses one that does not reach the conclusion on its own steps or leaves a step out", async () => {
    const view = aView("electric-ferries");
    const [savings, chargers] = view.lines;
    const written = await call("write_view", view);
    expect(written.body).toMatchObject({
      reasoning: {
        lines: [{ steps: ["battery-prices", "replacement"] }, chargers],
        ifWrong: { title: view.ifWrong.title },
      },
    });

    const refused = async (change: Record<string, unknown>) =>
      JSON.stringify((await call("write_view", { ...view, ...change })).body);
    expect(
      await refused({
        lines: [
          { ...savings, steps: ["battery-prices"] },
          { ...chargers, steps: ["grid-limits", "replacement"] },
        ],
      }),
    ).toContain("do not: battery-prices");
    expect(await refused({ lines: [savings, savings] })).toContain(
      "in none: grid-limits",
    );
    expect(
      await refused({
        ifWrong: {
          ...view.ifWrong,
          links: [viewLink("cheap-diesel", "replacement")],
        },
      }),
    ).toContain("names replacement");
  });

  it("denies a case whose edge is a view when it names no view", async () => {
    const denied = await call(
      "write_own_case",
      ownCase("ACME", { edgeKind: "view" }),
    );
    expect(errorCode(denied.body)).toBe("view_edge_without_view");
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
