import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { POST } from "#src/app/api/runner/[tool]/route.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { MarketProvider } from "../market/types.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import {
  FIRST_DAY,
  FRIDAY_BEFORE,
  readyFund,
  ROSTER,
} from "../testing/ready-fund.ts";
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
    seat = "pm",
    meeting,
    secret = SECRET,
    requestId,
    provider = fakeMarketProvider(),
  }: {
    seat?: string;
    meeting?: string;
    secret?: string;
    requestId?: string;
    provider?: MarketProvider;
  } = {},
) {
  const headers = new Headers({
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
    [RUNNER_HEADERS.seat]: seat,
  });
  if (meeting) headers.set(RUNNER_HEADERS.meeting, meeting);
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
      new Request("http://localhost/api/runner/list_meetings", {
        method: "POST",
        headers: {
          Authorization: "Bearer anything",
          [RUNNER_HEADERS.seat]: "pm",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ tool: "list_meetings" }) },
    );
    expect(response.status).toBe(503);
  });

  it("refuses a wrong secret, an unknown seat and input that names a seat", async () => {
    await readyFund(db);
    expect((await call("list_meetings", {}, { secret: "wrong" })).status).toBe(
      401,
    );
    expect(await errorOf(await call("list_meetings", {}))).toMatchObject({
      status: 403,
      body: { error: { code: "unknown_seat" } },
    });
    expect(
      (await call("open_meeting", { roster: ROSTER }, { seat: "stranger" }))
        .status,
    ).toBe(403);

    const opened = await call("open_meeting", { roster: ROSTER });
    expect(opened.status).toBe(200);
    const { meeting } = (await opened.json()) as { meeting: { id: string } };

    expect(
      await errorOf(
        await call(
          "add_to_record",
          { kind: "statement", body: "Hi.", seat: "risk" },
          { meeting: meeting.id },
        ),
      ),
    ).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
    const said = await call(
      "add_to_record",
      { kind: "statement", body: "Good morning." },
      { seat: "analyst-tech", meeting: meeting.id },
    );
    expect(await said.json()).toMatchObject({
      seat: "analyst-tech",
      position: 2,
    });
    expect(
      await errorOf(
        await call(
          "propose_order",
          {
            symbol: "AAPL",
            side: "sell",
            quantity: 1,
            limitPrice: 210,
            validUntil: FIRST_DAY,
            unfilledPlan: "Wait.",
            rationale: "Trim.",
          },
          { seat: "analyst-tech", meeting: meeting.id },
        ),
      ),
    ).toMatchObject({ status: 403, body: { error: { code: "wrong_role" } } });
    expect((await call("no_such_tool", {})).status).toBe(404);
  });

  it("lets only the portfolio manager write the thesis and the playbook, only the risk officer the risk policy, and only a seat its own folder", async () => {
    await readyFund(db);
    const opened = await call("open_meeting", { roster: ROSTER });
    const { meeting } = (await opened.json()) as { meeting: { id: string } };
    const write = (path: string, seat: string) =>
      call(
        "write_file",
        { path, content: `By ${seat}.`, reason: "A first version." },
        { seat, meeting: meeting.id },
      );
    const remove = (path: string, seat: string) =>
      call(
        "delete_file",
        { path, reason: "Not needed." },
        { seat, meeting: meeting.id },
      );

    for (const seat of ["analyst-tech", "risk"]) {
      expect(await errorOf(await write("thesis.md", seat))).toMatchObject({
        status: 403,
        body: { error: { code: "wrong_role" } },
      });
    }
    expect((await write("risk-policy.md", "pm")).status).toBe(403);
    expect((await write("thesis.md", "pm")).status).toBe(200);
    expect((await write("risk-policy.md", "risk")).status).toBe(200);
    expect((await write("research/AAPL.md", "analyst-tech")).status).toBe(200);
    expect((await remove("thesis.md", "analyst-tech")).status).toBe(403);
    expect((await remove("risk-policy.md", "pm")).status).toBe(403);

    for (const seat of ["analyst-tech", "risk"]) {
      expect(await errorOf(await write("playbook.md", seat))).toMatchObject({
        status: 403,
        body: { error: { code: "wrong_role" } },
      });
      expect((await remove("playbook.md", seat)).status).toBe(403);
    }
    expect((await write("playbook.md", "pm")).status).toBe(200);
    expect((await remove("playbook.md", "pm")).status).toBe(200);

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

    const read = await call("read_all_files", {}, { seat: "risk" });
    const { files } = z
      .object({
        files: z.array(z.object({ path: z.string(), content: z.string() })),
      })
      .parse(await read.json());
    expect(files.find((file) => file.path === "thesis.md")?.content).toBe(
      "By pm.",
    );
  });

  it("refuses a file with a NUL character, as in a binary file, and stores nothing", async () => {
    await readyFund(db);
    const opened = await call("open_meeting", { roster: ROSTER });
    const { meeting } = (await opened.json()) as { meeting: { id: string } };
    const written = await call(
      "write_file",
      { path: "private/pm/lib.so", content: "\u007fELF\u0000" },
      { meeting: meeting.id },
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
    const opened = await call("open_meeting", { roster: ROSTER });
    const { meeting } = (await opened.json()) as { meeting: { id: string } };
    const requestId = crypto.randomUUID();
    const send = ({
      quantity = 1,
      provider,
    }: { quantity?: number; provider?: MarketProvider } = {}) =>
      call(
        "propose_order",
        {
          symbol: "AAPL",
          side: "buy",
          quantity,
          limitPrice: 190,
          validUntil: FIRST_DAY,
          unfilledPlan: "Wait.",
          rationale: "A start.",
        },
        { meeting: meeting.id, requestId, provider },
      );
    const countOrders = async () => {
      const orders = await call("get_orders", {}, { meeting: meeting.id });
      return ((await orders.json()) as { orders: unknown[] }).orders.length;
    };
    return { send, countOrders };
  }

  it("gives a resent call the first answer, also while the first send still runs, and proposes its order once", async () => {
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
  // resend after an answer that could not be kept proposed it again.
  it("proposes a resent order once when the first send's answer could not be kept", async () => {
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

  it("proposes the order once when a resend takes over the claim of a send that still runs", async () => {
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

  it("keeps a refusal and gives it to a resend", async () => {
    const { send, countOrders } = await openForOrders();
    const refused = await send({ quantity: 1000 });
    const resent = await send({ quantity: 1000 });

    expect(refused.status).toBe(409);
    expect(await resent.text()).toBe(await refused.text());
    expect(await countOrders()).toBe(0);
  });
});
