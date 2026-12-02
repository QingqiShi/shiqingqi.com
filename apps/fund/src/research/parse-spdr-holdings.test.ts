import { describe, expect, it } from "vitest";
import { parseSpdrHoldings } from "./parse-spdr-holdings.ts";
import { HOLDINGS_HEADER as HEADER, sheetXml } from "./testing/sheet-xml.ts";

describe("parseSpdrHoldings", () => {
  it("reads the fund, the date and the stocks, in Yahoo's form", () => {
    const file = sheetXml([
      [1, ["Fund Name:", "State Street® SPDR® S&P 500® ETF Trust"]],
      [2, ["Ticker Symbol:", "SPY"]],
      [3, ["Holdings:", "As of 27-Nov-2026"]],
      [5, HEADER],
      [6, ["APPLE INC", "AAPL", "037833100", "2046251", 7.1, "-", 1, "USD"]],
      [
        7,
        [
          "BERKSHIRE HATHAWAY INC CL B",
          "BRK.B",
          "084670702",
          "2073390",
          1.6,
          "-",
          1,
          "USD",
        ],
      ],
      [8, ["US DOLLAR", "-", "999USDZ92", "-", 0.1, "-", 1, "USD"]],
      [
        9,
        [
          "CONTRA HOLOGIC INCORPO",
          "2602335D",
          "436CVR021",
          "-",
          0,
          "-",
          1,
          "USD",
        ],
      ],
      [
        10,
        ["SOME FOREIGN LINE", "ABC", "000000000", "1234567", 0, "-", 1, "EUR"],
      ],
      [
        11,
        [
          "BROWN FORMAN CORP CLASS B",
          "BF.B",
          "115637209",
          "2146838",
          0,
          "-",
          1,
          "USD",
        ],
      ],
      [13, ["AFTER THE GAP", "LATE", "000000001", "7654321", 0, "-", 1, "USD"]],
    ]);
    expect(parseSpdrHoldings(file)).toEqual({
      fundName: "State Street® SPDR® S&P 500® ETF Trust",
      fundTicker: "SPY",
      asOf: "2026-11-27",
      members: [
        { symbol: "AAPL", name: "APPLE INC", cusip: "037833100" },
        {
          symbol: "BRK-B",
          name: "BERKSHIRE HATHAWAY INC CL B",
          cusip: "084670702",
        },
        {
          symbol: "BF-B",
          name: "BROWN FORMAN CORP CLASS B",
          cusip: "115637209",
        },
      ],
    });
  });

  it("refuses a file with no header row", () => {
    const file = sheetXml([
      [1, ["Fund Name:", "SPDR S&P 500"]],
      [2, ["Ticker Symbol:", "SPY"]],
      [3, ["Holdings:", "As of 27-Nov-2026"]],
      [5, ["APPLE INC", "AAPL"]],
    ]);
    expect(() => parseSpdrHoldings(file)).toThrow(/no header row/);
  });
});
