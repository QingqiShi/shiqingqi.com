import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, expect, it } from "vitest";
import { researchToolNamed } from "./research-tools.ts";
import { fakeSourceProvider } from "./testing/fake-source-provider.ts";

const NOW = new Date("2026-11-24T22:00:00Z");
const TICKERS = "https://www.sec.gov/files/company_tickers.json";
const SUBMISSIONS = "https://data.sec.gov/submissions/CIK0001045810.json";
const DATA_SETS =
  "https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets";
const DATA_SET =
  "https://www.sec.gov/files/datastandardsinnovation/data/form-13f-data-sets/01jun2026-31aug2026_form13f.zip";
const OWN_13G =
  "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000062/primary_doc.xml";
const HOLDER_13G =
  "https://www.sec.gov/Archives/edgar/data/1045810/000210011926000017/primary_doc.xml";

const fixture = (name: string) =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");

const INFOTABLE =
  "ACCESSION_NUMBER\tCUSIP\tVALUE\n0000000001-26-000001\t67066G104\t1000\n";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "research-13f-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it("unzips the data set once into its folder, without the signatures and the zip, and denies a period that is not published yet", async () => {
  const sources = fakeSourceProvider({
    urls: {
      [TICKERS]: fixture("sec-company-tickers.json"),
      [SUBMISSIONS]: fixture("sec-submissions-nvda-schedule13.json"),
      [DATA_SETS]: fixture("sec-13f-data-sets.html"),
      [OWN_13G]: fixture("sec-schedule13g-own.xml"),
      [HOLDER_13G]: fixture("sec-schedule13g-holder.xml"),
    },
    downloads: {
      [DATA_SET]: zipSync({
        "SUBMISSION.tsv": strToU8(
          "ACCESSION_NUMBER\tFILING_DATE\tSUBMISSIONTYPE\tCIK\tPERIODOFREPORT\n0000000001-26-000001\t14-AUG-2026\t13F-HR\t0000000001\t30-JUN-2026\n",
        ),
        "COVERPAGE.tsv": strToU8(
          "ACCESSION_NUMBER\tISAMENDMENT\tAMENDMENTTYPE\n0000000001-26-000001\tN\t\n",
        ),
        "INFOTABLE.tsv": strToU8(INFOTABLE),
        "SIGNATURE.tsv": strToU8("ACCESSION_NUMBER\tNAME\n"),
      }),
    },
  });
  const read = (input: unknown) =>
    researchToolNamed("get_institutional_holdings").run(input, {
      dir,
      provider: sources,
      now: NOW,
    });
  const downloads = () =>
    sources.calls.filter((entry) => entry.kind === "secDownload").length;

  await expect(read({ period: "2026-09-30" })).rejects.toMatchObject({
    code: "period_not_published",
  });
  await expect(read({ period: "2026-09-30" })).rejects.toThrow(
    "The newest period that can be asked for is 2026-06-30",
  );
  expect(downloads()).toBe(0);

  const [first] = await Promise.all([read({ symbols: ["nvda"] }), read({})]);
  expect(first).toMatchObject({
    period: "2026-06-30",
    folder: "sec/13f/2026-06-30",
    files: [
      { file: "sec/13f/2026-06-30/COVERPAGE.tsv" },
      { file: "sec/13f/2026-06-30/INFOTABLE.tsv", bytes: INFOTABLE.length },
      { file: "sec/13f/2026-06-30/SUBMISSION.tsv" },
    ],
    columns: {
      "INFOTABLE.tsv": ["ACCESSION_NUMBER", "CUSIP", "VALUE"],
      "COVERPAGE.tsv": ["ACCESSION_NUMBER", "ISAMENDMENT", "AMENDMENTTYPE"],
      "SUBMISSION.tsv": [
        "ACCESSION_NUMBER",
        "FILING_DATE",
        "SUBMISSIONTYPE",
        "CIK",
        "PERIODOFREPORT",
      ],
    },
    cusips: {
      NVDA: {
        cusip: "67066G104",
        classTitle: "Common Stock",
        filing: { accession: "0002100119-26-000017" },
      },
    },
  });
  expect(readdirSync(join(dir, "sec/13f")).sort()).toEqual([
    "2026-06-30",
    "data-sets.html",
  ]);
  expect(downloads()).toBe(1);

  await read({ period: "2026-06-30" });
  expect(downloads()).toBe(1);
});
