import { describe, expect, it } from "vitest";
import { POST as remove } from "./remove/route.ts";
import { POST as correct } from "./route.ts";

const ORIGIN = "https://fund.test";

const post = (
  route: (request: Request) => Promise<Response>,
  path: string,
  body: unknown,
  origin: string,
) =>
  route(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("the user's routes for corrections of closes", () => {
  const routes = [
    {
      route: correct,
      path: "/api/close-corrections",
      body: { symbol: "AAPL", date: "2026-06-02", close: 220, note: "x" },
    },
    {
      route: remove,
      path: "/api/close-corrections/remove",
      body: { id: "2b6fadfc-bba9-48ea-9250-6ad91cf25621" },
    },
  ];

  it("deny a request that no page of the app sent", async () => {
    for (const { route, path, body } of routes) {
      expect(
        (await post(route, path, body, "https://elsewhere.test")).status,
      ).toBe(403);
    }
  });

  it("deny a request with no sign-in session", async () => {
    for (const { route, path, body } of routes) {
      expect((await post(route, path, body, ORIGIN)).status).toBe(401);
    }
  });
});
