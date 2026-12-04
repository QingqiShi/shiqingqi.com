import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readMarketOverview } from "./read-market-overview.ts";
import { spdrHoldingsUrl } from "./read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import { fakeSourceProvider } from "./testing/fake-source-provider.ts";
import { HOLDINGS_HEADER, sheetXml } from "./testing/sheet-xml.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "market-overview-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const holdings = (fund: string, tickers: readonly string[]) =>
  sheetXml([
    [1, ["Fund Name:", `SPDR ${fund}`]],
    [2, ["Ticker Symbol:", fund.toUpperCase()]],
    [3, ["Holdings:", "As of 27-Nov-2026"]],
    [5, HOLDINGS_HEADER],
    ...tickers.map((ticker, row): [number, string[]] => [
      6 + row,
      [ticker, ticker, "000000000", "0000000", "1", "-", "1", "USD"],
    ]),
  ]);

describe("readMarketOverview", () => {
  it("gives each stock the sector of the sector fund that holds it, filters by it, and says which sector's file is missing", async () => {
    const members: Record<string, string[]> = { xlk: ["AAPL"], xle: ["XOM"] };
    const files: [string, Uint8Array][] = [
      [spdrHoldingsUrl("spy"), holdings("spy", ["AAPL", "XOM", "BRK.B"])],
      ...SECTOR_FUNDS.filter(({ fund }) => fund !== "xlf").map(
        ({ fund }): [string, Uint8Array] => [
          spdrHoldingsUrl(fund),
          holdings(fund, members[fund] ?? []),
        ],
      ),
    ];
    const provider = fakeSourceProvider({
      quotes: JSON.stringify(
        ["AAPL", "XOM", "BRK-B"].map((symbol) => ({
          symbol,
          regularMarketPrice: 100,
        })),
      ),
      bytes: Object.fromEntries(files),
    });
    const context = { dir, provider, now: new Date("2026-11-27T15:00:00Z") };
    const read = (sector?: string) =>
      readMarketOverview(context, {
        sector,
        fields: ["regularMarketPrice"],
      });

    const all = await read();
    expect(all.stocks).toEqual([
      {
        symbol: "AAPL",
        sector: "Information Technology",
        regularMarketPrice: 100,
      },
      { symbol: "XOM", sector: "Energy", regularMarketPrice: 100 },
      { symbol: "BRK-B", sector: null, regularMarketPrice: 100 },
    ]);
    expect(all.fetchFailures).toEqual([
      expect.objectContaining({ source: "ssga_sector_holdings", key: "xlf" }),
    ]);
    expect((await read("energy")).stocks.map((stock) => stock.symbol)).toEqual([
      "XOM",
    ]);
    await expect(read("Tech")).rejects.toMatchObject({
      code: "unknown_sector",
    });
  });

  it("asks the provider once for all the symbols named, on every read, and not again for the day's list of companies", async () => {
    const provider = fakeSourceProvider({
      quotes: JSON.stringify([
        { symbol: "AAPL", regularMarketPrice: 100 },
        { symbol: "XOM", regularMarketPrice: 50 },
      ]),
      bytes: Object.fromEntries(
        SECTOR_FUNDS.map(({ fund }) => [
          spdrHoldingsUrl(fund),
          holdings(fund, []),
        ]),
      ),
    });
    const read = (now: string) =>
      readMarketOverview(
        { dir, provider, now: new Date(now) },
        { symbols: ["AAPL", "XOM", "NONE"], fields: ["regularMarketPrice"] },
      );

    const first = await read("2026-11-27T15:00:00Z");
    expect(first.stocks).toEqual([
      { symbol: "AAPL", sector: null, regularMarketPrice: 100 },
      { symbol: "XOM", sector: null, regularMarketPrice: 50 },
    ]);
    expect(Object.keys(first.missing ?? {})).toEqual(["NONE"]);

    expect((await read("2026-11-27T15:01:00Z")).fetchedAt).toBe(
      "2026-11-27T15:01:00.000Z",
    );
    expect(provider.calls.filter(({ kind }) => kind === "quotes")).toEqual([
      { kind: "quotes", target: "AAPL,XOM,NONE" },
      { kind: "quotes", target: "AAPL,XOM,NONE" },
    ]);
    expect(
      provider.calls.filter(({ kind }) => kind === "getBytes"),
    ).toHaveLength(SECTOR_FUNDS.length);
  });
});
