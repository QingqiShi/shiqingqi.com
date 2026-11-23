import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { releaseFeedSchema } from "#src/research/release-feeds.ts";
import { ResearchError } from "#src/research/research-error.ts";
import { researchToolNamed } from "#src/research/research-tools.ts";
import type { ResearchContext, UniverseStock } from "#src/research/types.ts";
import type { PlatformAnswer } from "./platform-client.ts";

/** What `get_data` reaches the platform with: `PlatformClient` or a test's stand-in. */
export interface PlatformCaller {
  call: (
    tool: "get_bars" | "get_dividends" | "refresh_data" | "get_universe",
    input: unknown,
    seatId: string,
  ) => Promise<PlatformAnswer>;
}

export interface DataContext extends ResearchContext {
  platform: PlatformCaller;
  seatId: string;
}

const text = z.string();
const texts = z.array(z.string());

/** Every field that any dataset takes, all optional; each dataset checks its own. */
export const DATA_FIELDS = {
  symbols: texts.optional(),
  from: text.optional(),
  to: text.optional(),
  refresh: z.boolean().optional(),
  sector: text.optional(),
  fields: texts.optional(),
  source: text.optional(),
  month: text.optional(),
  last: z.number().optional(),
  forms: texts.optional(),
  limit: z.number().optional(),
  accession: text.optional(),
  document: text.optional(),
  concepts: texts.optional(),
  search: text.optional(),
  period: text.optional(),
};

export type DataField = keyof typeof DATA_FIELDS;
export type DataInput = {
  [K in DataField]?: z.output<(typeof DATA_FIELDS)[K]>;
};

/** A dataset's input that its own schema refuses; `issues` uses the caller's field names. */
export class DataInputError extends Error {
  readonly issues: string;

  constructor(issues: string) {
    super(issues);
    this.name = "DataInputError";
    this.issues = issues;
  }
}

export interface DataSet {
  /** What the dataset holds, for the description of the tool. */
  about: string;
  /** Which fields it takes, in words, for the description and the errors. */
  takes: string;
  /** Where the data comes from and how far to trust it, when the description names no source. */
  source?: string;
  fields: readonly DataField[];
  run: (input: DataInput, context: DataContext) => Promise<unknown>;
}

/** The names of the inputs below that the caller gives under another name. */
const CALLER_NAME: Record<string, string> = {
  symbol: "symbols",
  before: "to",
  since: "from",
};

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path
        .map((part) => CALLER_NAME[String(part)] ?? String(part))
        .join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

function withoutUndefined(
  input: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
}

function check(schema: z.ZodType, input: Record<string, unknown>): unknown {
  const parsed = schema.safeParse(withoutUndefined(input));
  if (!parsed.success) throw new DataInputError(describeIssues(parsed.error));
  return parsed.data;
}

/** The single symbol of a dataset about one company. */
function oneSymbol(symbols: readonly string[] | undefined): string | undefined {
  if (symbols !== undefined && symbols.length > 1) {
    throw new DataInputError(
      "symbols: give one company; ask once for each company",
    );
  }
  return symbols?.[0];
}

/** `to` is the last day wanted; the sources take the day after it. */
function dayAfter(to: string | undefined): string | undefined {
  if (to === undefined || !z.iso.date().safeParse(to).success) return to;
  return addDays(to, 1);
}

/** The note on a dataset from Yahoo Finance. */
const YAHOO = "Sourced from Yahoo Finance.";

const YAHOO_PRICES =
  "Sourced from Yahoo Finance; the portfolio is marked at these prices. If a price, dividend or split looks wrong, verify it against another source and fix it with correct_data.";

const YAHOO_STATEMENTS =
  "Sourced from Yahoo Finance: the statements are standardised and can lag a new filing. For as-reported figures, use financial_facts or filings.";

const YAHOO_EARNINGS =
  "Sourced from Yahoo Finance. For as-reported figures, use financial_facts or filings.";

function research(
  tool: string,
  about: string,
  takes: string,
  fields: readonly DataField[],
  toInput: (input: DataInput) => Record<string, unknown> = (input) => input,
  source?: string,
): DataSet {
  const researchTool = researchToolNamed(tool);
  return {
    about,
    takes,
    ...(source === undefined ? {} : { source }),
    fields,
    run: (input, context) =>
      researchTool.run(check(researchTool.input, toInput(input)), context),
  };
}

function platformBody(answer: PlatformAnswer): unknown {
  // A body that is not JSON is an error page of the server, which can hold
  // paths of the program: the seat never sees it.
  if (typeof answer.body === "string") {
    throw new Error(
      "The platform answered a data read with a body that is not JSON.",
    );
  }
  if (!answer.ok && answer.status >= 500) {
    throw new Error(
      `The platform failed on a data read with ${String(answer.status)}.`,
    );
  }
  if (!answer.ok) {
    const refusal = z
      .object({ error: z.object({ code: z.string(), message: z.string() }) })
      .safeParse(answer.body);
    throw refusal.success
      ? new ResearchError(refusal.data.error.code, refusal.data.error.message)
      : new ResearchError(
          "unavailable",
          "The data couldn't be loaded just now. Try again, or carry on without it.",
        );
  }
  return answer.body;
}

const objectBody = z.record(z.string(), z.unknown());

const universeBody = z.object({
  stocks: z.array(
    z.object({ symbol: z.string(), sector: z.string().nullable() }),
  ),
});

/** The stocks of the universe in force, as the platform's `get_universe` gives them. */
export async function universeInForce(
  platform: PlatformCaller,
  seatId: string,
): Promise<readonly UniverseStock[]> {
  return universeBody.parse(
    platformBody(await platform.call("get_universe", {}, seatId)),
  ).stocks;
}

const prices: DataSet = {
  about:
    "daily price bars with dividends and stock splits, unadjusted (as traded on each date).",
  takes: "symbols; from and to are optional.",
  source: YAHOO_PRICES,
  fields: ["symbols", "from", "to", "refresh"],
  run: async (input, { platform, seatId }) => {
    const range = withoutUndefined({
      symbols: input.symbols,
      from: input.from,
      before: dayAfter(input.to),
    });
    check(RUNNER_TOOL_INPUTS.get_bars.input, range);
    const refreshFailures = input.refresh
      ? (z
          .object({ failures: z.array(z.unknown()) })
          .safeParse(
            platformBody(
              await platform.call(
                "refresh_data",
                { symbols: input.symbols },
                seatId,
              ),
            ),
          ).data?.failures ?? [])
      : [];
    const bars = objectBody.parse(
      platformBody(await platform.call("get_bars", range, seatId)),
    );
    const { dividends } = z
      .object({ dividends: z.unknown() })
      .parse(platformBody(await platform.call("get_dividends", range, seatId)));
    return {
      ...bars,
      dividends,
      ...(refreshFailures.length === 0 ? {} : { refreshFailures }),
    };
  },
};

/** The datasets of `get_data`, in the order the description lists them. */
export const DATA_SET_NAMES = [
  "prices",
  "quotes",
  "financials",
  "earnings",
  "news",
  "releases",
  "treasury_yields",
  "inflation_and_jobs",
  "fed_funds_rate",
  "filings",
  "filing_document",
  "financial_facts",
  "insider_trades",
  "institutional_holdings",
] as const;

export type DataSetName = (typeof DATA_SET_NAMES)[number];

export const DATA_SETS: Record<DataSetName, DataSet> = {
  prices,
  quotes: research(
    "get_market_overview",
    "a once-a-day snapshot of price, valuation, 52-week range and volume for the S&P 500, or for any symbols you name.",
    "sector, symbols and fields are optional filters. fields takes the data provider's own field names, such as regularMarketPrice, forwardPE, fiftyTwoWeekHigh, marketCap and dividendYield; without it you get a default set, and the result lists every field available. It has no cash-flow, debt or margin figures: those are in financials.",
    ["sector", "symbols", "fields", "refresh"],
    undefined,
    YAHOO,
  ),
  financials: research(
    "get_fundamentals",
    "financial statements (quarterly, annual and trailing twelve months) and key figures such as margins, growth, debt, the consensus price target and earnings dates.",
    "symbols.",
    ["symbols", "refresh"],
    undefined,
    YAHOO_STATEMENTS,
  ),
  earnings: research(
    "get_earnings_history",
    "reported and estimated earnings per share by quarter.",
    "symbols.",
    ["symbols", "refresh"],
    undefined,
    YAHOO_EARNINGS,
  ),
  news: research(
    "get_news",
    "recent news headlines.",
    "symbols.",
    ["symbols", "refresh"],
    undefined,
    YAHOO,
  ),
  releases: research(
    "get_releases",
    "the latest items from one official or newswire feed.",
    `source: ${releaseFeedSchema.options.slice(0, -1).join(", ")} or ${releaseFeedSchema.options.at(-1) ?? ""}.`,
    ["source", "refresh"],
  ),
  treasury_yields: research(
    "get_treasury_yields",
    "the US Treasury's daily par yield curve, by month.",
    "month (YYYY-MM) is optional; the default is this month and last.",
    ["month", "refresh"],
  ),
  inflation_and_jobs: research(
    "get_bls_series",
    "CPI, core CPI, the unemployment rate and nonfarm payrolls from the Bureau of Labor Statistics.",
    "No parameters but refresh. The source allows only a few requests a day, so call it once.",
    ["refresh"],
  ),
  fed_funds_rate: research(
    "get_fed_funds_rate",
    "the effective federal funds rate for the most recent published days.",
    "last (number of days, default 30) is optional.",
    ["last", "refresh"],
  ),
  filings: {
    about:
      "a company's recent SEC filings, newest first; insider forms are left out unless you name them in forms.",
    takes:
      "symbols (one company); forms, from, to and limit (default 40, maximum 200) are optional. Given only symbols and accession, it lists the files in that filing.",
    fields: ["symbols", "forms", "from", "to", "limit", "refresh", "accession"],
    run: (input, context) => {
      const symbol = oneSymbol(input.symbols);
      if (input.accession === undefined) {
        const list = researchToolNamed("get_filings");
        return list.run(
          check(list.input, {
            symbol,
            forms: input.forms,
            from: input.from,
            before: dayAfter(input.to),
            limit: input.limit,
            refresh: input.refresh,
          }),
          context,
        );
      }
      const others = (["forms", "from", "to", "limit", "refresh"] as const)
        .filter((field) => input[field] !== undefined)
        .join(", ");
      if (others !== "") {
        throw new DataInputError(
          `with accession, give only symbols; leave out ${others}`,
        );
      }
      const filing = researchToolNamed("get_filing");
      return filing.run(
        check(filing.input, { symbol, accession: input.accession }),
        context,
      );
    },
  },
  filing_document: research(
    "get_filing_document",
    "one document from an SEC filing, saved in full as a text file in the research folder; the result gives its path, size and first 1,500 characters.",
    "symbols (one company), accession, and document (the file name as shown in the filing's file list).",
    ["symbols", "accession", "document"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      accession: input.accession,
      document: input.document,
    }),
  ),
  financial_facts: research(
    "get_financial_facts",
    "a company's XBRL financial data from the SEC: the concepts it reports, or the values of up to 20 concepts.",
    "symbols (one company); concepts (such as us-gaap:NetIncomeLoss), search (to find concepts, such as revenue) and from (default three years back) are optional.",
    ["symbols", "concepts", "search", "from", "refresh"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      concepts: input.concepts,
      search: input.search,
      since: input.from,
      refresh: input.refresh,
    }),
  ),
  insider_trades: research(
    "get_insider_trades",
    "insider trades in a company's shares, from Form 4 filings made between two dates.",
    "symbols (one company); from (default 90 days back) and to are optional.",
    ["symbols", "from", "to", "refresh"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      from: input.from,
      before: dayAfter(input.to),
      refresh: input.refresh,
    }),
  ),
  institutional_holdings: research(
    "get_institutional_holdings",
    "the SEC's Form 13F data set for one quarter end, as tab-separated files in the research folder, with a guide to reading them.",
    "period (the last day of a quarter; default the latest published) and symbols (up to 20, to get each one's CUSIP) are optional.",
    ["period", "symbols"],
  ),
};
