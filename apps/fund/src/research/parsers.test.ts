import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeBody } from "./decode-body.ts";
import { filingText } from "./filing-text.ts";
import { parseBls } from "./parse-bls.ts";
import { parseCompanyFacts } from "./parse-company-facts.ts";
import { parseEarnings } from "./parse-earnings.ts";
import { parseEffr } from "./parse-effr.ts";
import { parseFilingIndex } from "./parse-filing-index.ts";
import { parseForm13fDataSets } from "./parse-form13f-data-sets.ts";
import { parseForm4 } from "./parse-form4.ts";
import { parseNews } from "./parse-news.ts";
import { parseQuotes } from "./parse-quotes.ts";
import { parseRss } from "./parse-rss.ts";
import { parseSchedule13 } from "./parse-schedule13.ts";
import { parseSecTickers } from "./parse-sec-tickers.ts";
import { parseSubmissions } from "./parse-submissions.ts";
import { parseTreasuryYields } from "./parse-treasury-yields.ts";
import { RELEASE_FEEDS } from "./release-feeds.ts";

const bytes = (name: string) =>
  new Uint8Array(readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
const text = (name: string) => decodeBody(bytes(name), null);

describe("the release feeds", () => {
  it("read the Fed feed through its byte order mark, CDATA and character references", () => {
    expect(text("fed.xml").startsWith("﻿")).toBe(true);
    const items = parseRss(text("fed.xml"), RELEASE_FEEDS.fed);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title:
        "Minutes of the Board's discount rate meetings on October 19 and October 28, 2026",
      link: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261124a.htm",
      publishedAt: "2026-11-24T19:00:00.000Z",
      summary:
        "Minutes of the Board's discount rate meetings on October 19 and October 28, 2026",
    });
  });

  it("give a feed of one item as a list of one", () => {
    expect(
      parseRss(text("fed-monetary-one-item.xml"), RELEASE_FEEDS.fed_monetary),
    ).toMatchObject([
      {
        title:
          "Minutes of the Federal Open Market Committee, October 27-28, 2026",
      },
    ]);
  });

  it("read a Latin-1 feed with its own dates and resolve a relative link", () => {
    const today = parseRss(text("eia-today.xml"), RELEASE_FEEDS.eia_today);
    expect(today[0].publishedAt).toBe("2026-11-24T14:00:00.000Z");
    expect(today.map((item) => item.summary).join(" ")).toContain(
      "April 1–October 31",
    );
    expect(today.at(-1)?.summary).toContain("El Niño.");
    const press = parseRss(text("eia-press.xml"), RELEASE_FEEDS.eia_press);
    expect(press[0].link).toBe(
      "https://www.eia.gov/pressroom/releases/press594.php",
    );
    expect(parseRss(text("fda.xml"), RELEASE_FEEDS.fda)[0].publishedAt).toBe(
      "2026-11-23T18:25:08.000Z",
    );
  });

  it("strip the HTML of a wire release down to its text", () => {
    const [first] = parseRss(text("prnewswire.rss"), RELEASE_FEEDS.prnewswire);
    expect(first.summary).toMatch(
      /^Complaint alleges Tenax Therapeutics, Inc\. misled investors .* Glancy Prongay Wolke & Rotter LLP \("Glancy"\) announced today that the class\.\.\.$/,
    );
  });
});

describe("the Treasury yield curve", () => {
  it("gives every maturity of a day under a readable name, and null for a field the file marks null", () => {
    const { rows, fields } = parseTreasuryYields(text("treasury-2026-11.xml"));
    expect(rows.map((row) => row.date)).toEqual(["2026-11-02", "2026-11-03"]);
    expect(rows[0]).toMatchObject({ "1mo": 4.05, "1.5mo": 4.09, "10yr": 4.91 });
    expect(fields).toMatchObject({
      "1.5mo": "BC_1_5MONTH",
      "10yr": "BC_10YEAR",
      "30yrDisplay": "BC_30YEARDISPLAY",
    });
    expect(Object.keys(fields)).toHaveLength(15);

    const [one] = parseTreasuryYields(
      text("treasury-one-entry-with-null.xml"),
    ).rows;
    expect(one).toMatchObject({
      date: "2026-11-04",
      "1mo": 4.01,
      "1.5mo": null,
    });
  });

  it("gives no row for a month with no entry", () => {
    expect(parseTreasuryYields(text("treasury-empty-month.xml")).rows).toEqual(
      [],
    );
  });
});

describe("the macro series", () => {
  it("read the BLS points with a missing month as null and the footnotes as text", () => {
    const { series } = parseBls(text("bls.json"));
    expect([...series.keys()]).toEqual([
      "CUUR0000SA0",
      "CUUR0000SA0L1E",
      "LNS14000000",
      "CES0000000001",
    ]);
    expect(series.get("CUUR0000SA0")?.[0]).toEqual({
      year: "2026",
      period: "M10",
      periodName: "October",
      value: 337.511,
    });
    expect(
      series.get("CUUR0000SA0")?.find((point) => point.year === "2025"),
    ).toEqual({
      year: "2025",
      period: "M10",
      periodName: "October",
      value: null,
      footnotes: ["Data unavailable due to the 2025 lapse in appropriations"],
    });
    expect(series.get("CES0000000001")?.[0].footnotes).toEqual(["preliminary"]);
  });

  it("refuse a BLS answer that did not succeed", () => {
    expect(() =>
      parseBls(
        JSON.stringify({
          status: "REQUEST_NOT_PROCESSED",
          message: ["daily threshold reached"],
          Results: {},
        }),
      ),
    ).toThrow(/REQUEST_NOT_PROCESSED: daily threshold reached/);
  });

  it("read the effective federal funds rate as given", () => {
    expect(parseEffr(text("effr.json"))[0]).toEqual({
      effectiveDate: "2026-11-23",
      percentRate: 3.88,
      targetRateFrom: 3.75,
      targetRateTo: 4,
      percentPercentile1: 3.85,
      percentPercentile25: 3.88,
      percentPercentile75: 3.89,
      percentPercentile99: 3.95,
      volumeInBillions: 87,
      revisionIndicator: "",
    });
  });
});

describe("the Yahoo answers", () => {
  it("give each quote by symbol with the provider's own fields", () => {
    const quotes = parseQuotes(text("yahoo-quote.json"));
    expect(quotes.get("AAPL")).toMatchObject({
      regularMarketPrice: 352.4852,
      regularMarketTime: "2026-11-24T20:16:42.000Z",
      averageAnalystRating: "2.2 - Buy",
    });
  });

  it("keep only the news the provider relates to the symbol", () => {
    const body = text("yahoo-search-news.json");
    expect(parseNews(body, "NVDA")).toHaveLength(3);
    expect(parseNews(body, "AAPL")).toEqual([
      {
        title:
          "Trump Warns of \u201cPaying 200 Percent on Chips\u201d in Two Years. That Pushes TSMC Toward a $22.6 Billion Texas Plant",
        publisher: "TIKR",
        link: "https://finance.yahoo.com/markets/stocks/articles/trump-warns-paying-200-percent-195922778.html",
        publishedAt: "2026-11-24T19:59:22.000Z",
        type: "STORY",
        relatedTickers: ["TSM", "INTC", "NVDA", "AAPL"],
      },
    ]);
  });

  it("give both earnings lists with the provider's own values", () => {
    const earnings = parseEarnings(text("yahoo-earnings.json"));
    expect(earnings.quarterly.at(-1)).toEqual({
      fiscalQuarter: "3Q2027",
      calendarQuarter: "3Q2026",
      periodEndDate: "2026-10-31T00:00:00.000Z",
      reportedDate: "2026-11-17T21:20:00.000Z",
      actual: 2.68,
      estimate: 2.47313,
      difference: "0.21",
      surprisePct: "8.36",
    });
    expect(earnings).toMatchObject({
      currentQuarterEstimate: 2.88028,
      currentFiscalQuarter: "4Q2027",
      earningsDate: [],
      isEarningsDateEstimate: false,
    });
    expect(earnings.history.at(-1)).toEqual({
      quarter: "2026-10-31T00:00:00.000Z",
      epsActual: 2.68,
      epsEstimate: 2.47313,
      epsDifference: 0.21,
      surprisePercent: 0.0836,
      currency: "USD",
    });
  });
});

describe("the SEC's EDGAR answers", () => {
  it("find a company's CIK by its ticker, a share class with a dash", () => {
    const companies = parseSecTickers(text("sec-company-tickers.json"));
    expect(companies.get("NVDA")).toEqual({
      ticker: "NVDA",
      cik: 1045810,
      title: "NVIDIA CORP",
    });
    expect(companies.get("BRK-B")?.cik).toBe(1067983);
  });

  it("give the recent filings newest first, with the items of an 8-K and the primary document outside the rendered view's folder", () => {
    const { company, filings, hasOlderFiles } = parseSubmissions(
      text("sec-submissions-nvda.json"),
    );
    expect(company).toEqual({
      name: "NVIDIA CORP",
      cik: "0001045810",
      sic: "3674",
      sicDescription: "Semiconductors & Related Devices",
      fiscalYearEnd: "0131",
    });
    expect(hasOlderFiles).toBe(true);
    expect(filings).toHaveLength(40);
    expect(filings[0]).toEqual({
      form: "4",
      filedOn: "2026-11-23",
      acceptedAt: "2026-11-23T21:54:28.000Z",
      reportDate: "2026-11-19",
      items: [],
      accession: "0001696841-26-000016",
      description: "FORM 4",
      primaryDocument: "wk-form4_1795470863.xml",
      url: "https://www.sec.gov/Archives/edgar/data/1045810/000169684126000016/wk-form4_1795470863.xml",
    });
    expect(
      filings.find((filing) => filing.accession === "0001045810-26-000088"),
    ).toMatchObject({ form: "8-K", items: ["2.02", "9.01"] });
    expect(
      filings.find((filing) => filing.form === "SCHEDULE 13G"),
    ).toMatchObject({ reportDate: null, description: null });
  });

  it("list the files of a filing, with a size the index leaves empty as null", () => {
    const files = parseFilingIndex(
      text("sec-filing-index-8k.json"),
      "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/index.json",
    );
    expect(files.find((file) => file.name === "nov23pressrelease.htm")).toEqual(
      {
        name: "nov23pressrelease.htm",
        size: 7529,
        lastModified: "2026-11-23 08:57:54",
        url: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nov23pressrelease.htm",
      },
    );
    expect(files[0].size).toBeNull();
  });

  it("read an inline XBRL document as lines of text without its hidden parts", () => {
    const document = filingText(text("sec-8k.htm"), "nvda-20261122.htm");
    expect(
      document.startsWith("UNITED STATES\nSECURITIES AND EXCHANGE COMMISSION"),
    ).toBe(true);
    expect(document).not.toContain("0001045810");
    expect(document).toContain("\nNVIDIA CORPORATION\n");
    expect(document).toContain(
      "Item 5.02. Departure of Directors or Certain Officers;",
    );
  });

  it("leave a comment out with the tags in it, and read a CDATA section as text", () => {
    expect(
      filingText("<p>one<!-- <p>never</p> -->two</p><p>three</p>", "a.htm"),
    ).toBe("onetwo\nthree");
    expect(
      filingText(
        "<a><!-- <b>never</b> --><b><![CDATA[1 < 2 <c>]]></b></a>",
        "a.xml",
      ),
    ).toBe("b: 1 < 2 <c>");
  });

  it("give every unit of a concept, also an old one beside the current one", () => {
    const { entityName, concepts } = parseCompanyFacts(
      text("sec-company-facts-clx.json"),
    );
    expect(entityName).toBe("THE CLOROX COMPANY");
    const eps = concepts.find(
      (concept) => concept.concept === "EarningsPerShareDiluted",
    );
    expect(Object.keys(eps?.units ?? {})).toEqual(["pure", "USD/shares"]);
    expect(eps?.units["USD/shares"].at(-1)).toEqual({
      start: "2026-07-01",
      end: "2026-09-30",
      val: 1.39,
      fy: 2027,
      fp: "Q1",
      form: "10-Q",
      filed: "2026-11-02",
      accn: "0000021076-26-000046",
      frame: "CY2026Q3",
    });
  });

  it("read the owners and the transactions of a Form 4, without the holding that has no transaction", () => {
    const form = parseForm4(text("sec-form4.xml"));
    expect(form.issuer).toEqual({
      cik: "0001045810",
      name: "NVIDIA CORP",
      tradingSymbol: "NVDA",
    });
    expect(form.rule10b5One).toBe(true);
    expect(form.reportingOwners).toEqual([
      {
        name: "Example Officer A.",
        isDirector: false,
        isOfficer: true,
        officerTitle: "EVP, General Counsel and Sec",
        isTenPercentOwner: false,
      },
    ]);
    expect(form.transactions).toHaveLength(2);
    expect(form.transactions[0]).toEqual({
      derivative: false,
      securityTitle: "Common Stock",
      date: "2026-11-19",
      code: "S",
      shares: 1434,
      pricePerShare: 146.0298,
      acquiredOrDisposed: "disposed",
      sharesOwnedAfter: 2686226,
      ownership: "indirect",
      natureOfOwnership: "By Trust",
      footnotes: ["F1", "F2", "F3"],
    });
    expect(form.footnotes.F2).toMatch(
      /^Represents weighted average sales price/,
    );
  });

  it("list the Form 13F data sets of both folders and both name shapes, each with the quarter whose reports it holds", () => {
    const sets = parseForm13fDataSets(
      text("sec-13f-data-sets.html"),
      "https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets",
    );
    expect(sets).toEqual([
      {
        fileName: "01jun2026-31aug2026_form13f.zip",
        label: "2026 June July August 13F",
        filedFrom: "2026-06-01",
        filedTo: "2026-08-31",
        period: "2026-06-30",
        url: "https://www.sec.gov/files/datastandardsinnovation/data/form-13f-data-sets/01jun2026-31aug2026_form13f.zip",
      },
      {
        fileName: "01mar2026-31may2026_form13f.zip",
        label: "2026 March April May 13F",
        filedFrom: "2026-03-01",
        filedTo: "2026-05-31",
        period: "2026-03-31",
        url: "https://www.sec.gov/files/structureddata/data/form-13f-data-sets/01mar2026-31may2026_form13f.zip",
      },
      {
        fileName: "01jan2024-29feb2024_form13f.zip",
        label: "2024 January February 13F",
        filedFrom: "2024-01-01",
        filedTo: "2024-02-29",
        period: "2023-12-31",
        url: "https://www.sec.gov/files/structureddata/data/form-13f-data-sets/01jan2024-29feb2024_form13f.zip",
      },
      {
        fileName: "2023q4_form13f.zip",
        label: "2023 Q4 13F",
        filedFrom: "2023-10-01",
        filedTo: "2023-12-31",
        period: "2023-09-30",
        url: "https://www.sec.gov/files/structureddata/data/form-13f-data-sets/2023q4_form13f.zip",
      },
    ]);
  });

  it("read the issuer and the CUSIP of a Schedule 13G, also with a namespace prefix on its elements", () => {
    expect(parseSchedule13(text("sec-schedule13g-holder.xml"))).toEqual({
      issuerCik: "0001045810",
      issuerName: "NVIDIA Corp",
      classTitle: "Common Stock",
      cusips: ["67066G104"],
    });
    expect(parseSchedule13(text("sec-schedule13g-own.xml"))).toEqual({
      issuerCik: "0001513845",
      issuerName: "Nebius Group N.V.",
      classTitle: "Class A Ordinary Shares",
      cusips: ["N97284108"],
    });
  });
});
