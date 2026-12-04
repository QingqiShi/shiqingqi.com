import { z } from "zod";
import { addDays } from "../fund/ledger/add-days.ts";
import { newYorkDay } from "./fetch-due.ts";
import { readBlsSeries } from "./read-bls-series.ts";
import { readEarningsHistory } from "./read-earnings-history.ts";
import { readFedFundsRate } from "./read-fed-funds-rate.ts";
import { readFilingDocument } from "./read-filing-document.ts";
import { readFiling } from "./read-filing.ts";
import { readFilings } from "./read-filings.ts";
import { readFinancialFacts } from "./read-financial-facts.ts";
import { readFundamentals } from "./read-fundamentals.ts";
import { readInsiderTrades } from "./read-insider-trades.ts";
import { readInstitutionalHoldings } from "./read-institutional-holdings.ts";
import { readMarketNews } from "./read-market-news.ts";
import { readMarketOverview } from "./read-market-overview.ts";
import { readNews } from "./read-news.ts";
import { readReleases } from "./read-releases.ts";
import { readTreasuryYields } from "./read-treasury-yields.ts";
import { releaseFeedSchema } from "./release-feeds.ts";
import { ResearchError } from "./research-error.ts";
import { relativeMessage } from "./research-file.ts";
import type { ResearchContext } from "./types.ts";

export interface ResearchTool {
  name: string;
  /** What the tool does, for the model that calls it. */
  description: string;
  input: z.ZodType;
  /**
   * Checks `input` against `input` and runs the tool. Throws only a
   * `ResearchError`, whose message holds no absolute path.
   */
  run: (input: unknown, context: ResearchContext) => Promise<unknown>;
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

function researchTool<S extends z.ZodType>(
  name: string,
  description: string,
  input: S,
  run: (context: ResearchContext, input: z.output<S>) => Promise<unknown>,
): ResearchTool {
  return {
    name,
    description,
    input,
    run: async (body, context) => {
      const parsed = input.safeParse(body ?? {});
      if (!parsed.success) {
        throw new ResearchError(
          "invalid_input",
          `The input is not valid: ${describeIssues(parsed.error)}.`,
        );
      }
      try {
        return await run(context, parsed.data);
      } catch (error) {
        if (error instanceof ResearchError) throw error;
        throw new ResearchError(
          "internal",
          `The tool failed for a reason it cannot report well: ${relativeMessage(error, context.dir)}`,
        );
      }
    },
  };
}

const day = z.iso.date();
const refresh = z.boolean().default(false);
const tickerSymbol = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(
    /^[\x21-\x7e]+$/,
    "give the symbol as the provider writes it, such as BRK-B",
  )
  .transform((value) => value.toUpperCase());
const symbols = z.array(tickerSymbol).min(1);
const symbol = z.string().trim().min(1);
const accession = z
  .string()
  .regex(
    /^\d{10}-\d{2}-\d{6}$/,
    "give the accession number as the list of filings shows it, such as 0001045810-26-000090",
  );
const documentName = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    "give the plain file name of the document, as the filing's list of files shows it, with no folder",
  )
  .refine((name) => !name.includes(".."), "the file name must not hold ..");
const quarterEnd = day.refine(
  (date) => ["03-31", "06-30", "09-30", "12-31"].includes(date.slice(5)),
  "give the last day of a calendar quarter, such as 2026-06-30",
);

/** The same day `years` years before `date`; 28 February for 29 February. */
function yearsBefore(date: string, years: number): string {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year - years, month - 1, dayOfMonth));
  if (target.getUTCMonth() !== month - 1) target.setUTCDate(0);
  return target.toISOString().slice(0, 10);
}

/**
 * The research tools that the runner gives to the seats. Each one reads
 * its sources through the files of the research folder and fetches a file
 * as its `FetchPolicy` says.
 */
export const RESEARCH_TOOLS: readonly ResearchTool[] = [
  researchTool(
    "get_market_overview",
    "Returns current quotes for the S&P 500 companies, or for any symbols you name (including ones outside the index): price, valuation, 52-week range, volume and more. The list of the S&P 500 companies is the daily holdings of the SPDR S&P 500 ETF (SPY), and each stock's sector that of the Select Sector SPDR fund that holds it. Filter by sector, symbols or fields.",
    z.strictObject({
      sector: z.string().min(1).optional(),
      symbols: symbols.optional(),
      fields: z.array(z.string().min(1)).min(1).optional(),
    }),
    readMarketOverview,
  ),
  researchTool(
    "get_news",
    "Returns recent news headlines for each symbol.",
    z.strictObject({ symbols }),
    readNews,
  ),
  researchTool(
    "get_market_news",
    "Returns the S&P 500's biggest gainers and losers of the last session and of the trading since its close, each with its news, and the newest market-wide headlines in that window.",
    z.strictObject({}),
    readMarketNews,
  ),
  researchTool(
    "get_earnings_history",
    "Returns reported and estimated earnings per share for each symbol, quarter by quarter.",
    z.strictObject({ symbols, refresh }),
    readEarningsHistory,
  ),
  researchTool(
    "get_fundamentals",
    "Returns the financial statements (quarterly, annual and trailing twelve months: revenue, net income, EPS, free cash flow, EBITDA, debt, cash and equity) and key figures for each symbol: price, market capitalisation, forward EPS, margins, growth, debt, analysts' price target and earnings dates.",
    z.strictObject({ symbols, refresh }),
    readFundamentals,
  ),
  researchTool(
    "get_releases",
    "Returns the latest items from one feed of official or newswire releases: the Federal Reserve, the FDA, the EIA or PR Newswire.",
    z.strictObject({ source: releaseFeedSchema }),
    readReleases,
  ),
  researchTool(
    "get_treasury_yields",
    "Returns the US Treasury's daily par yield curve for a month (YYYY-MM), or for the current and the previous month by default.",
    z.strictObject({
      month: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "give the month as YYYY-MM")
        .optional(),
      refresh,
    }),
    readTreasuryYields,
  ),
  researchTool(
    "get_bls_series",
    "Returns CPI, core CPI, the unemployment rate and nonfarm payrolls from the US Bureau of Labor Statistics. The source allows only a few requests a day, so call this once; do not call it per series or in a loop.",
    z.strictObject({ refresh }),
    readBlsSeries,
  ),
  researchTool(
    "get_fed_funds_rate",
    "Returns the effective federal funds rate for the most recent published days.",
    z.strictObject({ last: z.number().int().positive().default(30), refresh }),
    readFedFundsRate,
  ),
  researchTool(
    "get_filings",
    "Lists a company's recent SEC filings, newest first, for any company in the SEC's ticker list. Unless you name the form types, insider forms are left out.",
    z.strictObject({
      symbol,
      forms: z.array(z.string().trim().min(1)).min(1).optional(),
      from: day.optional(),
      before: day.optional(),
      limit: z.number().int().positive().max(200).default(40),
    }),
    readFilings,
  ),
  researchTool(
    "get_filing",
    "Lists the documents in one SEC filing, for example the press release attached to an earnings 8-K.",
    z.strictObject({ symbol, accession }),
    readFiling,
  ),
  researchTool(
    "get_filing_document",
    "Saves one document from an SEC filing as a plain-text file in the research folder, and returns its path, its size and its beginning.",
    z.strictObject({ symbol, accession, document: documentName }),
    readFilingDocument,
  ),
  researchTool(
    "get_financial_facts",
    "Returns a company's XBRL financial data from the SEC: the list of concepts it reports, or the reported values of up to 20 concepts since a date (three years back by default).",
    z.strictObject({
      symbol,
      concepts: z.array(z.string().trim().min(1)).min(1).max(20).optional(),
      search: z.string().trim().min(1).optional(),
      since: day.optional(),
      refresh,
    }),
    (context, input) =>
      readFinancialFacts(context, {
        ...input,
        since: input.since ?? yearsBefore(newYorkDay(context.now), 3),
      }),
  ),
  researchTool(
    "get_insider_trades",
    "Returns insiders' trades in a company's shares, taken from Form 4 filings within a range of filing dates (the last 90 days by default).",
    z.strictObject({
      symbol,
      from: day.optional(),
      before: day.optional(),
    }),
    (context, input) =>
      readInsiderTrades(context, {
        ...input,
        from: input.from ?? addDays(newYorkDay(context.now), -90),
      }),
  ),
  researchTool(
    "get_institutional_holdings",
    "Provides the SEC's Form 13F data set for a quarter end (the latest published one by default) as tab-separated files in the research folder, with a description of the columns and how to read them. Give up to 20 symbols to get each one's CUSIP, which identifies its rows.",
    z.strictObject({
      period: quarterEnd.optional(),
      symbols: symbols.max(20).optional(),
    }),
    readInstitutionalHoldings,
  ),
];

/** The research tool `name`; refuses a name that is not one. */
export function researchToolNamed(name: string): ResearchTool {
  const found = RESEARCH_TOOLS.find((item) => item.name === name);
  if (!found) {
    throw new ResearchError(
      "unknown_tool",
      `There is no research tool ${name}. The tools are: ${RESEARCH_TOOLS.map((item) => item.name).join(", ")}.`,
    );
  }
  return found;
}
