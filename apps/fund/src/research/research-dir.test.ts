import { describe, expect, it } from "vitest";
import { DEFAULT_TEAM_DIR, DEV_TEAM_DIR, teamDir } from "./research-dir.ts";

describe("teamDir", () => {
  it("gives the real fund's folder only to a deployed platform", () => {
    expect(teamDir({}, "https://fund.example.com")).toBe(DEFAULT_TEAM_DIR);
    expect(teamDir({})).toBe(DEV_TEAM_DIR);
    expect(teamDir({}, "http://localhost:3885")).toBe(DEV_TEAM_DIR);
    expect(teamDir({}, "http://127.0.0.1:3885")).toBe(DEV_TEAM_DIR);
    expect(
      teamDir(
        { FUND_TEAM_DIR: "/Users/Shared/other" },
        "https://fund.example.com",
      ),
    ).toBe("/Users/Shared/other");
  });
});
