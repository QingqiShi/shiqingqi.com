import { describe, expect, it } from "vitest";
import { sitePage } from "./site-page.ts";

describe("sitePage", () => {
  it.each([
    "/",
    "/research",
    "/stocks/BRK-B/reason",
    "/research/views/grid-storage-demand/chain",
    "/manager/sessions/7d0f4c55-5a0e-4a63-9c4b-3f6a1c2d9e10",
  ])("opens %s", (path) => {
    expect(sitePage(path)?.path).toBe(path);
  });

  it.each([
    "/stocks/ACME/trades",
    "/account",
    "/files",
    "/settings",
    "/manager/notes",
    "/manager/former",
    "/zh/research",
    "https://example.com/research",
    "//example.com",
    "/research/views/..",
    "/research/views/%2e%2e",
    "/stocks/..%2Faccount",
    "/stocks/ACME?show=100",
    "/api/runner/get_status",
  ])("does not open %s", (path) => {
    expect(sitePage(path)).toBeNull();
  });
});
