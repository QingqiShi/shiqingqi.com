import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screenParagraphs } from "./screen-paragraphs.ts";

const RAN_AT = new Date("2026-11-25T14:31:00Z");
const REASON = "[made-up] Businesses that earn well on their capital.";
const PASS_REASON = "[made-up] The price already assumes the margin recovers.";

function row(
  symbol: string,
  {
    held = false,
    decision,
    movePct = 0.5,
  }: {
    held?: boolean;
    decision?: "own" | "watch" | "pass";
    movePct?: number;
  } = {},
) {
  return {
    symbol,
    name: `${symbol} Corp. [made-up]`,
    marketValueUsd: 8_000_000_000,
    price: 40,
    movePct,
    yearMovePct: 12,
    trailingPe: 18,
    forwardPe: 15,
    fiftyTwoWeekHigh: 48,
    fiftyTwoWeekLow: 30,
    averageDailyVolume3Month: 1_200_000,
    priceToBook: 3.1,
    epsTrailingTwelveMonths: 2.2,
    held,
    case:
      decision === undefined
        ? null
        : decision === "pass"
          ? {
              decision,
              passedOn: "2026-11-03",
              priceWhenPassed: 44,
              passReason: PASS_REASON,
              lookAgainIf: ["[made-up] The price falls below USD 36"],
            }
          : { decision },
  };
}

/** A screen as `get_screen` gives it, with made-up stocks that the fund holds, follows or passed on. */
const SCREEN = {
  criteria: {
    writtenOn: "2026-11-24",
    conditions: [
      { measure: "return_on_capital_pct", above: 20, below: null },
      { measure: "ev_to_ebit", above: 0, below: 25 },
      { measure: "market_value_usd", above: 1_000_000_000, below: null },
    ],
    moverMovePct: 7,
    moverMinMarketValueUsd: 1_000_000_000,
    reason: REASON,
  },
  lists: {
    sessionDate: "2026-11-24",
    standing: {
      stocks: [
        row("ACME", { held: true, decision: "own" }),
        row("INITECH", { held: true }),
        row("GLOBX", { decision: "watch" }),
        row("UMBRL", { decision: "pass" }),
        row("HOOLI", { decision: "own" }),
        row("STARK"),
      ],
      total: 6,
    },
    movers: {
      stocks: [
        row("WAYNE", { movePct: -12.5, decision: "pass" }),
        row("ACME", { movePct: 9.1, held: true, decision: "own" }),
        row("TYRELL", { movePct: 8.4 }),
        row("CYBER", { movePct: -7.2 }),
      ],
      total: 4,
    },
  },
};

describe("screenParagraphs", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "screen-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("saves the lists' market figures in a file that holds nothing of the team's records, and names the held and cased stocks only in the message", async () => {
    const paragraphs = await screenParagraphs(SCREEN, { dir, ranAt: RAN_AT });

    const [name] = await readdir(path.join(dir, "screen"));
    const file = await readFile(path.join(dir, "screen", name), "utf8");
    expect(paragraphs.join("\n")).toContain(`screen/${name}`);
    for (const symbol of ["ACME", "STARK", "CYBER"]) {
      expect(file).toContain(`"${symbol}"`);
    }
    for (const teamOnly of [
      '"held"',
      '"case"',
      "decision",
      "passReason",
      PASS_REASON,
      REASON,
    ]) {
      expect(file).not.toContain(teamOnly);
    }

    const text = paragraphs.join("\n");
    expect(text).toContain(REASON);
    for (const symbol of ["ACME", "INITECH", "GLOBX", "UMBRL", "HOOLI"]) {
      expect(text).toContain(symbol);
    }
    expect(text).not.toContain("STARK");
    expect(text).not.toContain(PASS_REASON);
  });

  it("writes no file while there are no conditions or no lists", async () => {
    await screenParagraphs(
      { criteria: null, lists: null },
      { dir, ranAt: RAN_AT },
    );
    await screenParagraphs(
      { criteria: SCREEN.criteria, lists: null },
      { dir, ranAt: RAN_AT },
    );
    expect(await readdir(dir)).toEqual([]);
  });
});
