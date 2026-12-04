import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  fakeSourceProvider,
  type FakeSources,
} from "#src/research/testing/fake-source-provider.ts";
import type { DataContext, PlatformCaller } from "./data-sets.ts";
import { getData } from "./get-data.ts";
import type { PlatformAnswer } from "./platform-client.ts";

/** Tuesday, 17:00 in New York. */
const TUESDAY = new Date("2026-11-24T22:00:00Z");
const TICKERS = "https://www.sec.gov/files/company_tickers.json";
const SUBMISSIONS = "https://data.sec.gov/submissions/CIK0001045810.json";
const DOCUMENT =
  "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm";

const fixture = (name: string) =>
  readFileSync(
    new URL(`../research/fixtures/${name}`, import.meta.url),
    "utf8",
  );

interface PlatformCall {
  tool: string;
  input: unknown;
}

/** The platform's answers to the price reads, with `sessions` bars for each symbol. */
function fakePlatform(sessions: number): PlatformCaller & {
  calls: PlatformCall[];
} {
  const calls: PlatformCall[] = [];
  const symbolsOf = (input: unknown) =>
    z.object({ symbols: z.array(z.string()) }).parse(input).symbols;
  return {
    calls,
    call: (tool, input) => {
      calls.push({ tool, input });
      const bars = Array.from({ length: sessions }, (_, index) => ({
        date: `session ${String(index)}`,
        open: 100,
        high: 101,
        low: 99,
        close: 100.5,
        volume: 1_000_000,
      }));
      const bodies: Record<string, unknown> = {
        refresh_data: { barsAdded: 0, failures: [] },
        get_bars: {
          before: "2026-11-25",
          coverage: {},
          bars: Object.fromEntries(
            symbolsOf(input).map((symbol) => [symbol, bars]),
          ),
          splits: {},
        },
        get_dividends: { coverage: {}, dividends: [] },
      };
      const answer: PlatformAnswer = { ok: true, body: bodies[tool] };
      return Promise.resolve(answer);
    },
  };
}

let dir: string;

async function refusal(input: unknown) {
  try {
    await getData(input, contextWith({}));
  } catch (error) {
    return z.object({ code: z.string(), message: z.string() }).parse(error);
  }
  throw new Error("get_data did not refuse the input");
}

function contextWith(
  sources: FakeSources,
  platform: PlatformCaller = fakePlatform(1),
): DataContext {
  return {
    dir,
    provider: fakeSourceProvider(sources),
    now: TUESDAY,
    platform,
    seatId: "analyst-tech",
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "get-data-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("get_data", () => {
  it("answers a small research dataset inline, with the current time and the time of the fetch in New York", async () => {
    const answer = await getData(
      { dataset: "filings", symbols: ["nvda"], limit: 2 },
      contextWith({
        urls: {
          [TICKERS]: fixture("sec-company-tickers.json"),
          [SUBMISSIONS]: fixture("sec-submissions-nvda.json"),
        },
      }),
    );
    expect(answer).toMatchObject({
      now: "2026-11-24T17:00:00-05:00",
      fetchedAt: "2026-11-24T17:00:00-05:00",
      files: ["sec/company_tickers.json", "sec/submissions/CIK0001045810.json"],
    });
  });

  it("saves a filing document whole as text and gives its path and its beginning", async () => {
    const answer = await getData(
      {
        dataset: "filing_document",
        symbols: ["NVDA"],
        accession: "0001045810-26-000090",
        document: "nvda-20261122.htm",
      },
      contextWith({
        urls: {
          [TICKERS]: fixture("sec-company-tickers.json"),
          [DOCUMENT]: fixture("sec-8k.htm"),
        },
      }),
    );
    const { textFile, bytes, head } = z
      .object({ textFile: z.string(), bytes: z.number(), head: z.string() })
      .parse(answer);
    const saved = readFileSync(join(dir, textFile), "utf8");
    expect(Buffer.byteLength(saved)).toBe(bytes);
    expect(saved.startsWith(head)).toBe(true);
    expect(saved.toLowerCase()).toContain("item 5.02");
  });

  it("refuses a field the dataset does not take, and one company too many, naming the fields it takes", async () => {
    const wrongField = await refusal({
      dataset: "sp500",
      sector: "Energy",
      period: "2026-09-30",
    });
    expect(wrongField.code).toBe("invalid_input");
    for (const word of ["sp500", "period", "sector"]) {
      expect(wrongField.message).toContain(word);
    }
    const twoCompanies = await refusal({
      dataset: "filings",
      symbols: ["NVDA", "AAPL"],
    });
    expect(twoCompanies.code).toBe("invalid_input");
    for (const word of ["filings", "symbols", "accession"]) {
      expect(twoCompanies.message).toContain(word);
    }
  });

  it("fetches the latest prices first when asked, reads up to the last day given, and saves a large answer as a file", async () => {
    const platform = fakePlatform(400);
    const answer = await getData(
      {
        dataset: "prices",
        symbols: ["AAPL", "MSFT"],
        to: "2026-11-24",
        refresh: true,
      },
      contextWith({}, platform),
    );
    expect(platform.calls).toContainEqual({
      tool: "refresh_data",
      input: { symbols: ["AAPL", "MSFT"] },
    });
    expect(platform.calls).toContainEqual({
      tool: "get_bars",
      input: { symbols: ["AAPL", "MSFT"], before: "2026-11-25" },
    });
    const saved = z
      .object({
        file: z.string(),
        bytes: z.number(),
        keys: z.record(z.string(), z.number()),
      })
      .parse(answer);
    expect(saved.file).toMatch(/^answers\/prices-[0-9a-f]+\.json$/);
    expect(Object.keys(saved.keys)).toEqual(
      expect.arrayContaining(["bars", "dividends"]),
    );
    const body = z
      .object({ bars: z.record(z.string(), z.array(z.unknown())) })
      .parse(JSON.parse(readFileSync(join(dir, saved.file), "utf8")));
    expect(body.bars.MSFT).toHaveLength(400);
  });
});
