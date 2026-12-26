import { describe, expect, it } from "vitest";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import { ServerClient } from "./server-client.ts";

function requestId(init: RequestInit | undefined): string | undefined {
  return new Headers(init?.headers).get(RUNNER_HEADERS.request) ?? undefined;
}

describe("ServerClient", () => {
  it("sends a call again with the same request id until the server can be reached", async () => {
    const ids: (string | undefined)[] = [];
    const answers = [
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.resolve(new Response("Bad gateway", { status: 502 })),
      () => Promise.resolve(Response.json({ id: "o1" })),
    ];
    const client = new ServerClient("http://server.invalid", "secret", {
      fetch: (_url, init) => {
        ids.push(requestId(init));
        const next = answers.shift();
        if (next === undefined) throw new Error("Sent once too often.");
        return next();
      },
      now: () => new Date("2026-11-27T15:00:00Z"),
      pause: () => Promise.resolve(),
    });
    expect(await client.call("get_status", {}, "pm")).toEqual({
      ok: true,
      body: { id: "o1" },
    });
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps waiting past midnight in New York, until the wait is stopped", async () => {
    let clock = new Date("2026-11-28T04:58:00Z").getTime();
    let sends = 0;
    const client = new ServerClient("http://server.invalid", "secret", {
      fetch: () => {
        sends += 1;
        return Promise.resolve(new Response("", { status: 503 }));
      },
      now: () => new Date(clock),
      pause: (ms) => {
        clock += ms;
        if (clock > new Date("2026-11-28T08:00:00Z").getTime()) {
          client.stopWaiting();
        }
        return Promise.resolve();
      },
    });
    const answer = await client.call("get_status", {}, "pm");
    expect(answer).toMatchObject({ ok: false, status: 503 });
    expect(clock).toBeGreaterThan(new Date("2026-11-28T08:00:00Z").getTime());
    expect(sends).toBeGreaterThan(3);
  });

  it("returns a 409 and a 500 at once, without waiting", async () => {
    let sends = 0;
    const client = new ServerClient("http://server.invalid", "secret", {
      fetch: () => {
        sends += 1;
        return Promise.resolve(
          Response.json(
            { error: { code: "x" } },
            { status: sends === 1 ? 409 : 500 },
          ),
        );
      },
      pause: () => Promise.reject(new Error("No wait is wanted.")),
    });
    expect(await client.call("get_status", {}, "pm")).toMatchObject({
      status: 409,
    });
    expect(await client.call("get_status", {}, "pm")).toMatchObject({
      status: 500,
    });
  });

  it("gives no values, not even empty ones, when the server cannot read them", async () => {
    const client = new ServerClient("http://server.invalid", "secret", {
      fetch: () => Promise.resolve(new Response("", { status: 500 })),
      pause: () => Promise.reject(new Error("No wait is wanted.")),
    });
    await expect(client.harnessValues()).rejects.toThrow("status 500");
  });
});
