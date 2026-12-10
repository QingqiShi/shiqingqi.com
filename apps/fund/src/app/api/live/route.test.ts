import { describe, expect, it } from "vitest";
import { GET } from "./route.ts";

const read = (site: string) =>
  GET(
    new Request("https://fund.test/api/live", {
      headers: { "Sec-Fetch-Site": site },
    }),
  );

describe("the live valuation's route", () => {
  it("denies a read that no page of the app sent", async () => {
    expect((await read("cross-site")).status).toBe(403);
  });

  it("denies a read with no sign-in session", async () => {
    expect((await read("same-origin")).status).toBe(401);
  });
});
