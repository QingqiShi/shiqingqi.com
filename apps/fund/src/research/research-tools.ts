import { z } from "zod";
import { addDays } from "../fund/ledger/add-days.ts";
import { newYorkDay } from "./fetch-due.ts";
import { readFilingDocument } from "./read-filing-document.ts";
import { readFiling } from "./read-filing.ts";
import { readFilings } from "./read-filings.ts";
import { readFinancialFacts } from "./read-financial-facts.ts";
import { readIndexMembers } from "./read-index-members.ts";
import { readInsiderTrades } from "./read-insider-trades.ts";
import { readInstitutionalHoldings } from "./read-institutional-holdings.ts";
import { ResearchError } from "./research-error.ts";
import { relativeMessage } from "./research-file.ts";
import type { ResearchContext } from "./types.ts";

export interface ResearchTool {
  name: string;
  /** What the tool does, for the model that calls it. */
  description: string;
  input: z.ZodType;
  /**
   * Validates the input against the `input` schema and runs the tool. Throws
   * only a `ResearchError`, whose message holds no absolute path.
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
          `The tool failed with an unexpected error: ${relativeMessage(error, context.dir)}`,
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

/** The day `years` years before `date`; 28 February when `date` is 29 February. */
function yearsBefore(date: string, years: number): string {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year - years, month - 1, dayOfMonth));
  if (target.getUTCMonth() !== month - 1) target.setUTCDate(0);
  return target.toISOString().slice(0, 10);
}

/**
 * The research tools that the runner gives to the agents. Each tool reads
 * its sources from files in the research folder, and fetches a file when its
 * `FetchPolicy` says so.
 */
export const RESEARCH_TOOLS: readonly ResearchTool[] = [
  researchTool(
    "get_index_members",
    "Returns the S&P 500 companies, each with its name and GICS sector. The companies come from the daily holdings of the SPDR S&P 500 ETF (SPY), and each company's sector comes from the Select Sector SPDR fund that holds it. Filter by sector.",
    z.strictObject({ sector: z.string().min(1).optional() }),
    readIndexMembers,
  ),
  researchTool(
    "get_filings",
    "Lists the recent SEC filings of any company in the SEC's ticker list, newest first. Insider forms are left out unless you name the form types.",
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
    "Provides the SEC's Form 13F data set for a quarter end (the latest published one by default) as tab-separated files in the research folder, with a description of the columns and how to read them. Give up to 20 symbols to get each company's CUSIP, the key to its rows.",
    z.strictObject({
      period: quarterEnd.optional(),
      symbols: symbols.max(20).optional(),
    }),
    readInstitutionalHoldings,
  ),
];

/** The research tool called `name`. Denies a name that is no tool. */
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
