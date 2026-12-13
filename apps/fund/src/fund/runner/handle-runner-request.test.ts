import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { POST } from "#src/app/api/runner/[tool]/route.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import { listFiles } from "../files/list-files.ts";
import type { MarketProvider } from "../market/types.ts";
import { readMessageLog } from "../message-log/read-message-log.ts";
import {
  agentTotals,
  loadSessionExpenses,
} from "../team-expenses/load-session-expenses.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import {
  FIRST_DAY,
  FRIDAY_BEFORE,
  readyFund,
  ROSTER,
} from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { handleRunnerRequest } from "./handle-runner-request.ts";
import { RUNNER_HEADERS } from "./runner-headers.ts";

const SECRET = "test-runner-secret";

let db: TestDb;
let blobDir: string;

beforeEach(async () => {
  db = await createTestDb();
  blobDir = await mkdtemp(path.join(tmpdir(), "fund-runner-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await db.close();
  await rm(blobDir, { recursive: true, force: true });
});

function call(
  tool: string,
  body: unknown,
  {
    agent = "pm",
    teamSession,
    secret = SECRET,
    requestId,
    provider = fakeMarketProvider(),
  }: {
    agent?: string;
    teamSession?: string;
    secret?: string;
    requestId?: string;
    provider?: MarketProvider;
  } = {},
) {
  const headers = new Headers({
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
    [RUNNER_HEADERS.agent]: agent,
  });
  if (teamSession) headers.set(RUNNER_HEADERS.teamSession, teamSession);
  if (requestId) headers.set(RUNNER_HEADERS.request, requestId);
  return handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      blobs: () => localBlobStore(blobDir),
      language: "en",
      now: () => inNewYork(FIRST_DAY),
    },
  );
}

async function errorOf(response: Response) {
  const body: unknown = await response.json();
  return { status: response.status, body };
}

describe("the runner interface", () => {
  it("does nothing when no secret is configured", async () => {
    vi.stubEnv("FUND_RUNNER_SECRET", "");
    const response = await POST(
      new Request("http://localhost/api/runner/list_team_sessions", {
        method: "POST",
        headers: {
          Authorization: "Bearer anything",
          [RUNNER_HEADERS.agent]: "pm",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ tool: "list_team_sessions" }) },
    );
    expect(response.status).toBe(503);
  });

  it("denies a wrong secret, an unknown agent and input that names an agent", async () => {
    await readyFund(db);
    expect(
      (await call("list_team_sessions", {}, { secret: "wrong" })).status,
    ).toBe(401);
    expect(await errorOf(await call("list_team_sessions", {}))).toMatchObject({
      status: 403,
      body: { error: { code: "unknown_agent" } },
    });
    expect(
      (
        await call(
          "open_team_session",
          { roster: ROSTER },
          { agent: "stranger" },
        )
      ).status,
    ).toBe(403);

    const opened = await call("open_team_session", { roster: ROSTER });
    expect(opened.status).toBe(200);
    const { teamSession } = (await opened.json()) as {
      teamSession: { id: string };
    };

    expect(
      await errorOf(
        await call(
          "add_to_message_log",
          { kind: "statement", body: "Hi.", agent: "risk" },
          { teamSession: teamSession.id },
        ),
      ),
    ).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
    const said = await call(
      "add_to_message_log",
      { kind: "statement", body: "Good morning." },
      { agent: "analyst-tech", teamSession: teamSession.id },
    );
    expect(await said.json()).toMatchObject({
      agent: "analyst-tech",
      position: 2,
    });
    expect(
      await errorOf(
        await call(
          "place_order",
          {
            symbol: "AAPL",
            side: "sell",
            quantity: 1,
            limitPrice: 210,
            validUntil: FIRST_DAY,
            unfilledPlan: "Wait.",
            rationale: "Trim.",
          },
          { agent: "analyst-tech", teamSession: teamSession.id },
        ),
      ),
    ).toMatchObject({ status: 403, body: { error: { code: "wrong_role" } } });
    expect((await call("no_such_tool", {})).status).toBe(404);
  });

  it("lets only the portfolio manager write the thesis, no agent the playbook or the risk policy, and only an agent its own folder", async () => {
    await readyFund(db);
    const opened = await call("open_team_session", { roster: ROSTER });
    const { teamSession } = (await opened.json()) as {
      teamSession: { id: string };
    };
    const write = (path: string, agent: string) =>
      call(
        "write_file",
        { path, content: `By ${agent}.`, reason: "A first version." },
        { agent, teamSession: teamSession.id },
      );
    const remove = (path: string, agent: string) =>
      call(
        "delete_file",
        { path, reason: "Not needed." },
        { agent, teamSession: teamSession.id },
      );

    for (const agent of ["analyst-tech", "risk"]) {
      expect(await errorOf(await write("thesis.md", agent))).toMatchObject({
        status: 403,
        body: { error: { code: "wrong_role" } },
      });
    }
    expect((await write("thesis.md", "pm")).status).toBe(200);
    expect((await write("research/AAPL.md", "analyst-tech")).status).toBe(200);
    expect((await remove("thesis.md", "analyst-tech")).status).toBe(403);

    for (const path of ["playbook.md", "risk-policy.md"]) {
      for (const agent of ["pm", "risk", "analyst-tech"]) {
        expect(await errorOf(await write(path, agent))).toMatchObject({
          status: 403,
          body: { error: { code: "read_only" } },
        });
        expect((await remove(path, agent)).status).toBe(403);
      }
    }

    expect((await write("private/risk/wts.py", "risk")).status).toBe(200);
    for (const response of [
      await write("private/risk/wts.py", "pm"),
      await write("private/risk/new.md", "analyst-tech"),
      await remove("private/risk/wts.py", "pm"),
    ]) {
      expect(await errorOf(response)).toMatchObject({
        status: 403,
        body: { error: { code: "not_your_folder" } },
      });
    }
    expect((await remove("private/risk/wts.py", "risk")).status).toBe(200);

    const read = await call("read_all_files", {}, { agent: "risk" });
    const { files } = z
      .object({
        files: z.array(z.object({ path: z.string(), content: z.string() })),
      })
      .parse(await read.json());
    expect(files.find((file) => file.path === "thesis.md")?.content).toBe(
      "By pm.",
    );
  });

  it("keeps what the former team left from every agent, and shows it to the investor", async () => {
    await readyFund(db);
    const formerOpened = await call("open_team_session", { roster: ROSTER });
    const former = (
      (await formerOpened.json()) as { teamSession: { id: string } }
    ).teamSession.id;
    const asFormer = { teamSession: former };
    for (const [tool, input] of [
      ["write_file", { path: "private/pm/sizes.md", content: "ACME at 30%." }],
      ["add_to_message_log", { kind: "said", body: "Buy ACME." }],
      ["set_reminder", { dueOn: FIRST_DAY, body: "Trim ACME." }],
      ["close_team_session", { minutes: "ACME at 30%." }],
    ] as const) {
      expect((await call(tool, input, asFormer)).status).toBe(200);
    }
    for (const table of [
      "file_versions",
      "team_sessions",
      "reminders",
      "orders",
      "trade_log_entries",
    ]) {
      await db.execute(sql.raw(`update ${table} set archived = true`));
    }

    const opened = await call("open_team_session", { roster: ROSTER });
    const now = ((await opened.json()) as { teamSession: { id: string } })
      .teamSession.id;
    const filesOf = async () =>
      z
        .object({ files: z.array(z.object({ path: z.string() })) })
        .parse(await (await call("read_all_files", {})).json())
        .files.map((file) => file.path);
    expect(await filesOf()).toEqual([]);
    const sessions = z
      .object({ teamSessions: z.array(z.object({ id: z.string() })) })
      .parse(await (await call("list_team_sessions", {})).json());
    expect(sessions.teamSessions.map((session) => session.id)).toEqual([now]);
    expect(
      (await call("read_message_log", { teamSessionId: former })).status,
    ).toBe(404);
    expect(
      await (await call("get_reminders", {}, { teamSession: now })).json(),
    ).toEqual({ reminders: [] });

    const investorFiles = await listFiles(db);
    expect(investorFiles).toMatchObject([
      { path: "private/pm/sizes.md", archived: true },
    ]);
    expect(
      (await readMessageLog(db, { teamSessionId: former })).entries.some(
        (entry) => entry.body === "Buy ACME.",
      ),
    ).toBe(true);

    expect(
      (
        await call(
          "write_file",
          { path: "private/pm/sizes.md", content: "ACME at 30%." },
          { teamSession: now },
        )
      ).status,
    ).toBe(200);
    expect(await filesOf()).toEqual(["private/pm/sizes.md"]);
  });

  it("denies a file with a NUL character, as in a binary file, and stores nothing", async () => {
    await readyFund(db);
    const opened = await call("open_team_session", { roster: ROSTER });
    const { teamSession } = (await opened.json()) as {
      teamSession: { id: string };
    };
    const written = await call(
      "write_file",
      { path: "private/pm/lib.so", content: "\u007fELF\u0000" },
      { teamSession: teamSession.id },
    );
    expect(await errorOf(written)).toMatchObject({
      status: 400,
      body: { error: { code: "not_text" } },
    });
    const read = await call("read_all_files", {});
    expect(await read.json()).toEqual({ files: [] });
  });

  async function openForOrders() {
    await readyFund(db);
    await seed.investmentCase(db, "AAPL");
    const opened = await call("open_team_session", { roster: ROSTER });
    const { teamSession } = (await opened.json()) as {
      teamSession: { id: string };
    };
    const requestId = crypto.randomUUID();
    const send = ({
      quantity = 1,
      provider,
    }: { quantity?: number; provider?: MarketProvider } = {}) =>
      call(
        "place_order",
        {
          symbol: "AAPL",
          side: "buy",
          quantity,
          limitPrice: 190,
          validUntil: FIRST_DAY,
          unfilledPlan: "Wait.",
          rationale: "A start.",
        },
        { teamSession: teamSession.id, requestId, provider },
      );
    const countOrders = async () => {
      const orders = await call(
        "get_orders",
        {},
        { teamSession: teamSession.id },
      );
      return ((await orders.json()) as { orders: unknown[] }).orders.length;
    };
    return { send, countOrders };
  }

  it("books each team expense once, however often the runner sends it", async () => {
    await readyFund(db);
    expect((await call("open_team_session", { roster: ROSTER })).status).toBe(
      200,
    );
    const expenses = [
      { teamSession: FIRST_DAY, process: 0, agent: "pm", usd: 1.2345 },
      { teamSession: FIRST_DAY, process: 0, agent: "risk", usd: 0.5 },
      { teamSession: FIRST_DAY, process: 1, agent: "pm", usd: 0.25 },
      { teamSession: "2026-01-05", process: 0, agent: "pm", usd: 9 },
    ];
    for (const booked of [3, 0]) {
      const answer = await call(
        "record_expenses",
        { expenses },
        { requestId: crypto.randomUUID() },
      );
      expect(await answer.json()).toEqual({
        booked,
        unknownTeamSessions: ["2026-01-05"],
      });
    }
    expect(agentTotals(await loadSessionExpenses(db))).toEqual({
      pm: 1.4845,
      risk: 0.5,
    });
  });

  it("leaves the former team's expenses out of the fund's costs, and keeps their rows", async () => {
    await readyFund(db);
    const opened = async () =>
      z
        .object({ teamSession: z.object({ id: z.string(), key: z.string() }) })
        .parse(
          await (await call("open_team_session", { roster: ROSTER })).json(),
        ).teamSession;
    const book = (key: string, usd: number) =>
      call(
        "record_expenses",
        { expenses: [{ teamSession: key, process: 0, agent: "pm", usd }] },
        { requestId: crypto.randomUUID() },
      );
    const former = await opened();
    await book(former.key, 40);
    // The test's clock stands still: the former session must begin first, or the new one takes its key.
    await db.execute(
      sql`update team_sessions set archived = true, opened_at = opened_at - interval '1 hour'`,
    );
    const now = await opened();
    await book(now.key, 2.5);

    const asNow = { teamSession: now.id };
    expect(
      await (await call("get_scoreboard", {}, asNow)).json(),
    ).toMatchObject({
      spending: { thisMonthUsd: 2.5, last30DaysUsd: 2.5 },
    });
    const status = z
      .object({ nav: z.number(), netValue: z.number() })
      .parse(await (await call("get_status", {}, asNow)).json());
    expect(status.netValue).toBe(status.nav - 2.5);
    expect(agentTotals(await loadSessionExpenses(db))).toEqual({ pm: 42.5 });
  });

  it("gives a resent call the first answer, also while the first send still runs, and places its order once", async () => {
    const { send, countOrders } = await openForOrders();
    const sent = [...(await Promise.all([send(), send()])), await send()];
    const answers = await Promise.all(
      sent.map(async (response) => [response.status, await response.text()]),
    );
    expect(answers[0][0]).toBe(200);
    expect(answers.slice(1)).toEqual([answers[0], answers[0]]);
    expect(await countOrders()).toBe(1);
  });

  // A regression test: the order was committed before its answer, so a
  // resend after an answer that could not be stored placed it again.
  it("places a resent order once when the first send's answer could not be stored", async () => {
    const { send, countOrders } = await openForOrders();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await db.execute(
      sql.raw(`create function refuse_answer() returns trigger language plpgsql as $$
        begin raise exception 'The answer cannot be kept.'; end $$`),
    );
    await db.execute(
      sql.raw(`create trigger refuse_answer before update of status on runner_requests
        for each row execute function refuse_answer()`),
    );
    await send();
    await db.execute(sql.raw("drop trigger refuse_answer on runner_requests"));
    await db.execute(
      sql.raw(
        "update runner_requests set claimed_at = now() - interval '3 minutes'",
      ),
    );

    expect((await send()).status).toBe(200);
    expect(await countOrders()).toBe(1);
  });

  it("places the order once when a resend takes over the claim of a send that still runs", async () => {
    const { send, countOrders } = await openForOrders();
    await db.execute(sql.raw("delete from daily_bars where symbol = 'AAPL'"));
    const market = fakeMarketProvider({
      closes: { AAPL: [[FRIDAY_BEFORE, 200]] },
    });
    const fetching = Promise.withResolvers<undefined>();
    const fetched = Promise.withResolvers<undefined>();
    const first = send({
      provider: {
        ...market,
        priceHistory: async (symbol, range) => {
          fetching.resolve(undefined);
          await fetched.promise;
          return market.priceHistory(symbol, range);
        },
      },
    });
    await fetching.promise;
    await db.execute(
      sql.raw(
        "update runner_requests set claimed_at = now() - interval '3 minutes'",
      ),
    );
    const resent = await send({ provider: market });
    fetched.resolve(undefined);

    expect(resent.status).toBe(200);
    expect(await (await first).text()).toBe(await resent.text());
    expect(await countOrders()).toBe(1);
  });

  it("keeps a denial and gives it to a resend", async () => {
    const { send, countOrders } = await openForOrders();
    const denied = await send({ quantity: 1000 });
    const resent = await send({ quantity: 1000 });

    expect(denied.status).toBe(409);
    expect(await resent.text()).toBe(await denied.text());
    expect(await countOrders()).toBe(0);
  });
});
