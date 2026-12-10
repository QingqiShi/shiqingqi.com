import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeBody } from "./decode-body.ts";
import { filingText } from "./filing-text.ts";
import { parseCompanyFacts } from "./parse-company-facts.ts";
import { parseFilingIndex } from "./parse-filing-index.ts";
import { parseForm13fDataSets } from "./parse-form13f-data-sets.ts";
import { parseForm4 } from "./parse-form4.ts";
import { parseSchedule13 } from "./parse-schedule13.ts";
import { parseSecTickers } from "./parse-sec-tickers.ts";
import { parseSubmissions } from "./parse-submissions.ts";

const bytes = (name: string) =>
  new Uint8Array(readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
const text = (name: string) => decodeBody(bytes(name), null);

describe("the SEC's EDGAR answers", () => {
  it("finds a company's CIK by its ticker, including a share class with a dash", () => {
    const companies = parseSecTickers(text("sec-company-tickers.json"));
    expect(companies.get("NVDA")).toEqual({
      ticker: "NVDA",
      cik: 1045810,
      title: "NVIDIA CORP",
    });
    expect(companies.get("BRK-B")?.cik).toBe(1067983);
  });

  it("returns the recent filings newest first, with the items of an 8-K, and the primary document without the rendered view's folder", () => {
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

  it("lists the files of a filing, with null for a size that the index leaves empty", () => {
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

  it("reads an inline XBRL document as lines of text, without its hidden parts", () => {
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

  it("leaves out a comment together with the tags in it, and reads a CDATA section as text", () => {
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

  it("returns every unit of a concept, including an old unit beside the current one", () => {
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

  it("reads the owners and transactions of a Form 4, without a holding that has no transaction", () => {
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

  it("lists the Form 13F data sets from both folders and both name shapes, each with the quarter whose reports it holds", () => {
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

  it("reads the issuer and the CUSIP of a Schedule 13G, with or without a namespace prefix on its elements", () => {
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
