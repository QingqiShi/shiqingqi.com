import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readIndexMembers } from "./read-index-members.ts";
import { spdrHoldingsUrl } from "./read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import { fakeSourceProvider } from "./testing/fake-source-provider.ts";
import { HOLDINGS_HEADER, sheetXml } from "./testing/sheet-xml.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "index-members-"));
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
      [`${ticker} Inc`, ticker, "000000000", "0000000", "1", "-", "1", "USD"],
    ]),
  ]);

describe("readIndexMembers", () => {
  it("gives each company the sector of the sector fund that holds it (null when none does), filters by sector, and says which sector's file is missing", async () => {
    const members: Record<string, string[]> = { xlk: ["AAPL"], xle: ["XOM"] };
    const provider = fakeSourceProvider({
      bytes: Object.fromEntries([
        [spdrHoldingsUrl("spy"), holdings("spy", ["AAPL", "XOM", "BRK.B"])],
        ...SECTOR_FUNDS.filter(({ fund }) => fund !== "xlf").map(
          ({ fund }): [string, Uint8Array] => [
            spdrHoldingsUrl(fund),
            holdings(fund, members[fund] ?? []),
          ],
        ),
      ]),
    });
    const context = { dir, provider, now: new Date("2026-11-27T15:00:00Z") };

    const all = await readIndexMembers(context);
    expect(all).toMatchObject({
      asOf: "2026-11-27",
      members: [
        {
          symbol: "AAPL",
          name: "AAPL Inc",
          sector: "Information Technology",
        },
        { symbol: "XOM", name: "XOM Inc", sector: "Energy" },
        { symbol: "BRK-B", name: "BRK.B Inc", sector: null },
      ],
      fetchFailures: [{ source: "ssga_sector_holdings", key: "xlf" }],
    });
    expect(all.files).toContain("ssga/spy-holdings.xlsx");
    expect(
      (await readIndexMembers(context, { sector: "energy" })).members,
    ).toEqual([{ symbol: "XOM", name: "XOM Inc", sector: "Energy" }]);
    await expect(
      readIndexMembers(context, { sector: "Tech" }),
    ).rejects.toMatchObject({ code: "unknown_sector" });
  });
});
