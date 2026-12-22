import {
  getRedirectUrl,
  unstable_getResponseFromNextConfig,
} from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { movedPaths } from "./moved-paths.mjs";

async function redirectOf(path: string): Promise<string | null> {
  const response = await unstable_getResponseFromNextConfig({
    url: `https://fund.example${path}`,
    nextConfig: { redirects: () => Promise.resolve(movedPaths) },
  });
  return getRedirectUrl(response)?.replace("https://fund.example", "") ?? null;
}

describe("movedPaths", () => {
  it.each([
    ["/portfolio", "/"],
    ["/zh/portfolio", "/zh"],
    ["/cases", "/research"],
    ["/zh/cases/BRK.B", "/zh/stocks/BRK.B"],
    ["/thesis", "/research"],
    ["/thesis/views/power", "/research/views/power"],
    ["/zh/journal", "/zh/manager"],
    ["/journal/2026-11-10", "/manager/sessions/2026-11-10"],
    ["/risk", "/account/limits"],
    ["/zh/risk/policy", "/zh/account/limits/policy"],
  ])("sends %s to %s", async (from, to) => {
    expect(await redirectOf(from)).toBe(to);
  });

  it("leaves the pages of today where they are", async () => {
    expect(await redirectOf("/account/limits")).toBeNull();
    expect(await redirectOf("/zh/stocks/AAPL")).toBeNull();
  });
});
