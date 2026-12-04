import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { BLS_URL } from "./bls-series.ts";
import { readDocuments } from "./read-documents.ts";
import { researchToolNamed } from "./research-tools.ts";
import {
  fakeSourceProvider,
  type FakeSources,
} from "./testing/fake-source-provider.ts";

/** Tuesday, 17:00 in New York. */
const TUESDAY = new Date("2026-11-24T22:00:00Z");

const fixture = (name: string) =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

let dir: string;
let clock: Date;
let sources: ReturnType<typeof fakeSourceProvider>;

function setSources(recorded: FakeSources) {
  sources = fakeSourceProvider(recorded);
}

async function call(name: string, input: unknown) {
  try {
    return {
      ok: true,
      body: await researchToolNamed(name).run(input, {
        dir,
        provider: sources,
        now: clock,
      }),
    };
  } catch (error) {
    return { ok: false, body: error };
  }
}

const stored = (file: string) => readFileSync(join(dir, file), "utf8");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "research-"));
  clock = TUESDAY;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the research folder", () => {
  it("fetch a document that can change at any moment on every read, and give the stored copy with the failure when the source fails", async () => {
    const news = fixture("yahoo-search-news.json");
    setSources({ news: { AAPL: news } });
    const read = () => call("get_news", { symbols: ["aapl"] });

    expect(await read()).toMatchObject({
      ok: true,
      body: {
        news: {
          AAPL: {
            source: "yahoo_news",
            file: "yahoo/news/AAPL.json",
            fetchedAt: TUESDAY.toISOString(),
            items: [{ relatedTickers: ["TSM", "INTC", "NVDA", "AAPL"] }],
          },
        },
      },
    });
    expect(stored("yahoo/news/AAPL.json")).toBe(news);

    const minuteLater = new Date("2026-11-24T22:01:00Z");
    clock = minuteLater;
    const later = JSON.stringify({ ...JSON.parse(news), news: [] });
    setSources({ news: { AAPL: later } });
    expect(await read()).toMatchObject({
      body: {
        news: { AAPL: { fetchedAt: minuteLater.toISOString(), items: [] } },
      },
    });
    expect(stored("yahoo/news/AAPL.json")).toBe(later);
    expect(readdirSync(join(dir, "yahoo/news"))).toEqual(["AAPL.json"]);

    clock = new Date("2026-11-24T22:02:00Z");
    setSources({ failing: true });
    expect(await read()).toMatchObject({
      ok: true,
      body: {
        news: { AAPL: { fetchedAt: minuteLater.toISOString() } },
        fetchFailures: [{ source: "yahoo_news", key: "AAPL" }],
      },
    });
  });

  it("fetch a daily document when its file is from before today in New York, or with refresh", async () => {
    setSources({ urls: { [BLS_URL]: fixture("bls.json") } });
    await call("get_bls_series", {});
    // 23:00 in New York: a new day in UTC, the same day at the exchange.
    clock = new Date("2026-11-25T04:00:00Z");
    await call("get_bls_series", {});
    expect(sources.calls).toHaveLength(1);
    await call("get_bls_series", { refresh: true });
    expect(sources.calls).toHaveLength(2);
    clock = new Date("2026-11-25T15:00:00Z");
    await call("get_bls_series", {});
    expect(sources.calls).toHaveLength(3);
  });

  it("give the stored file and the failure when a fetch fails, refuse when no file is stored, and write no body its parser refuses", async () => {
    setSources({ failing: true });
    expect(await call("get_bls_series", {})).toMatchObject({
      ok: false,
      body: { code: "source_unavailable" },
    });

    setSources({
      urls: {
        [BLS_URL]: JSON.stringify({
          status: "REQUEST_NOT_PROCESSED",
          message: ["daily threshold reached"],
          Results: {},
        }),
      },
    });
    expect(await call("get_bls_series", {})).toMatchObject({
      ok: false,
      body: { code: "source_unavailable" },
    });
    expect(readdirSync(dir)).toEqual([]);

    setSources({ urls: { [BLS_URL]: fixture("bls.json") } });
    expect((await call("get_bls_series", {})).ok).toBe(true);

    setSources({ failing: true });
    clock = new Date("2026-11-25T22:00:00Z");
    expect(await call("get_bls_series", {})).toMatchObject({
      ok: true,
      body: {
        file: "bls/CUUR0000SA0_CUUR0000SA0L1E_LNS14000000_CES0000000001.json",
        fetchedAt: TUESDAY.toISOString(),
        series: [{ id: "CUUR0000SA0" }, { id: "CUUR0000SA0L1E" }, {}, {}],
        fetchFailures: [{ source: "bls" }],
      },
    });
  });

  it("refuse a key that would leave the folder before it fetches", async () => {
    setSources({ news: {} });
    expect(await call("get_news", { symbols: ["../../x"] })).toMatchObject({
      ok: false,
      body: { code: "invalid_key" },
    });
    await expect(
      readDocuments(
        { dir, now: clock },
        {
          source: "test",
          keys: ["x"],
          file: () => "../outside.json",
          policy: "daily",
          fetch: () => Promise.resolve("{}"),
          parse: (body) => body,
          what: () => "x",
          retry: () => "try again",
        },
      ),
    ).rejects.toMatchObject({ code: "invalid_key" });
    expect(sources.calls).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("the SEC's EDGAR", () => {
  const TICKERS = "https://www.sec.gov/files/company_tickers.json";
  const SUBMISSIONS = "https://data.sec.gov/submissions/CIK0001045810.json";
  const DOCUMENT =
    "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm";

  it("is not called at all when there is no identity for it", async () => {
    setSources({
      noSecIdentity: true,
      urls: { [TICKERS]: fixture("sec-company-tickers.json") },
    });
    expect(await call("get_filings", { symbol: "NVDA" })).toMatchObject({
      ok: false,
      body: {
        code: "not_configured",
        message: "Set FUND_SEC_USER_AGENT to use the SEC's EDGAR.",
      },
    });
    expect(sources.calls).toEqual([]);
  });

  it("leave out the insider forms when no forms are asked for", async () => {
    setSources({
      urls: {
        [TICKERS]: fixture("sec-company-tickers.json"),
        [SUBMISSIONS]: fixture("sec-submissions-nvda.json"),
      },
    });
    const { ok, body } = await call("get_filings", { symbol: "nvda" });
    expect(ok).toBe(true);
    expect(body).toMatchObject({
      company: { name: "NVIDIA CORP", cik: "0001045810", ticker: "NVDA" },
      files: ["sec/company_tickers.json", "sec/submissions/CIK0001045810.json"],
      insiderFormsLeftOut: ["3", "3/A", "4", "4/A", "5", "5/A", "144", "144/A"],
      matching: 13,
    });
    const forms = z
      .object({ filings: z.array(z.object({ form: z.string() })) })
      .parse(body)
      .filings.map((filing) => filing.form);
    expect(forms).toContain("SCHEDULE 13G");
    expect(forms).not.toContain("4");
    expect(forms).not.toContain("144");
  });

  it("fetch a filed document only when its file is missing, also with a new day", async () => {
    setSources({
      urls: {
        [TICKERS]: fixture("sec-company-tickers.json"),
        [DOCUMENT]: fixture("sec-8k.htm"),
      },
    });
    const read = () =>
      call("get_filing_document", {
        symbol: "NVDA",
        accession: "0001045810-26-000090",
        document: "nvda-20261122.htm",
      });
    expect(await read()).toMatchObject({
      ok: true,
      body: {
        textFile: "sec/text/1045810/000104581026000090/nvda-20261122.htm.txt",
        files: [
          "sec/company_tickers.json",
          "sec/archives/1045810/000104581026000090/nvda-20261122.htm",
        ],
      },
    });
    clock = new Date("2026-11-26T22:00:00Z");
    await read();
    const fetches = (url: string) =>
      sources.calls.filter((entry) => entry.target === url).length;
    expect(fetches(TICKERS)).toBe(2);
    expect(fetches(DOCUMENT)).toBe(1);
  });
});
