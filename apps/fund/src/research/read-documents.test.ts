import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { readDocuments } from "./read-documents.ts";
import { researchToolNamed } from "./research-tools.ts";
import {
  fakeSourceProvider,
  type FakeSources,
} from "./testing/fake-source-provider.ts";

/** Tuesday, 17:00 in New York. */
const TUESDAY = new Date("2026-11-24T22:00:00Z");
const TICKERS = "https://www.sec.gov/files/company_tickers.json";
const SUBMISSIONS = "https://data.sec.gov/submissions/CIK0001045810.json";
const SUBMISSIONS_FILE = "sec/submissions/CIK0001045810.json";
const FACTS = "https://data.sec.gov/api/xbrl/companyfacts/CIK0000021076.json";
const DOCUMENT =
  "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm";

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
  it("fetches a document that can change at any moment on every read, and returns the stored copy with the failure when the source fails", async () => {
    const submissions = fixture("sec-submissions-nvda.json");
    setSources({
      urls: {
        [TICKERS]: fixture("sec-company-tickers.json"),
        [SUBMISSIONS]: submissions,
      },
    });
    const read = () => call("get_filings", { symbol: "nvda" });

    expect(await read()).toMatchObject({
      ok: true,
      body: {
        fetchedAt: TUESDAY.toISOString(),
        files: ["sec/company_tickers.json", SUBMISSIONS_FILE],
      },
    });
    expect(stored(SUBMISSIONS_FILE)).toBe(submissions);

    const minuteLater = new Date("2026-11-24T22:01:00Z");
    clock = minuteLater;
    const later = JSON.stringify(JSON.parse(submissions));
    setSources({ urls: { [SUBMISSIONS]: later } });
    expect(await read()).toMatchObject({
      body: { fetchedAt: minuteLater.toISOString() },
    });
    expect(stored(SUBMISSIONS_FILE)).toBe(later);
    expect(readdirSync(join(dir, "sec/submissions"))).toEqual([
      "CIK0001045810.json",
    ]);

    clock = new Date("2026-11-24T22:02:00Z");
    setSources({ failing: true });
    expect(await read()).toMatchObject({
      ok: true,
      body: {
        fetchedAt: minuteLater.toISOString(),
        fetchFailures: [{ source: "sec_submissions", key: "0001045810" }],
      },
    });
  });

  it("fetches a daily document when its file is from before today in New York, or when refresh is set", async () => {
    setSources({
      urls: {
        [TICKERS]: fixture("sec-company-tickers.json"),
        [FACTS]: fixture("sec-company-facts-clx.json"),
      },
    });
    const facts = () =>
      sources.calls.filter((entry) => entry.target === FACTS).length;
    await call("get_financial_facts", { symbol: "CLX" });
    // 23:00 in New York: a new day in UTC, the same day at the exchange.
    clock = new Date("2026-11-25T04:00:00Z");
    await call("get_financial_facts", { symbol: "CLX" });
    expect(facts()).toBe(1);
    await call("get_financial_facts", { symbol: "CLX", refresh: true });
    expect(facts()).toBe(2);
    clock = new Date("2026-11-25T15:00:00Z");
    await call("get_financial_facts", { symbol: "CLX" });
    expect(facts()).toBe(3);
  });

  it("returns the stored file and the failure when a fetch fails, denies the read when no file is stored, and writes no body that its parser refuses", async () => {
    const tickers = fixture("sec-company-tickers.json");
    const read = () => call("get_financial_facts", { symbol: "CLX" });
    setSources({ urls: { [TICKERS]: tickers } });
    expect(await read()).toMatchObject({
      ok: false,
      body: { code: "source_unavailable" },
    });

    setSources({
      urls: { [TICKERS]: tickers, [FACTS]: JSON.stringify({ facts: {} }) },
    });
    expect(await read()).toMatchObject({
      ok: false,
      body: { code: "source_unavailable" },
    });
    expect(readdirSync(join(dir, "sec"))).toEqual(["company_tickers.json"]);

    setSources({
      urls: {
        [TICKERS]: tickers,
        [FACTS]: fixture("sec-company-facts-clx.json"),
      },
    });
    expect((await read()).ok).toBe(true);

    setSources({ urls: { [TICKERS]: tickers } });
    clock = new Date("2026-11-25T22:00:00Z");
    expect(await read()).toMatchObject({
      ok: true,
      body: {
        files: [
          "sec/company_tickers.json",
          "sec/companyfacts/CIK0000021076.json",
        ],
        fetchedAt: TUESDAY.toISOString(),
        company: { name: "THE CLOROX COMPANY" },
        fetchFailures: [{ source: "sec_company_facts" }],
      },
    });
  });

  it("denies a file that would leave the folder, before any fetch", async () => {
    setSources({});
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
  it("is not called when there is no identity to send to it", async () => {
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

  it("leaves out the insider forms when no forms are asked for", async () => {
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

  it("says how many insider filings it left out when nothing else was filed in the range", async () => {
    setSources({
      urls: {
        [TICKERS]: fixture("sec-company-tickers.json"),
        [SUBMISSIONS]: fixture("sec-submissions-nvda.json"),
      },
    });
    expect(
      await call("get_filings", {
        symbol: "nvda",
        from: "2026-11-18",
        before: "2026-11-23",
      }),
    ).toMatchObject({
      ok: true,
      body: {
        matching: 0,
        insiderFilingsLeftOut: {
          count: 1,
          newestFiledOn: "2026-11-19",
          byForm: { "144": 1 },
        },
      },
    });
  });

  it("fetches a filed document only when its file is missing, even on a new day", async () => {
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
