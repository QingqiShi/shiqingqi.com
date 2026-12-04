import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { ResearchError } from "#src/research/research-error.ts";
import { researchToolNamed } from "#src/research/research-tools.ts";
import type { ResearchContext } from "#src/research/types.ts";
import type { PlatformAnswer } from "./platform-client.ts";

/** What `get_data` reaches the platform with: `PlatformClient` or a test's stand-in. */
export interface PlatformCaller {
  call: (
    tool: "get_bars" | "get_dividends" | "refresh_data",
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

const YAHOO_PRICES =
  "Sourced from Yahoo Finance; the portfolio is marked at these prices. If a price, dividend or split looks wrong, verify it against another source and fix it with correct_data.";

function research(
  tool: string,
  about: string,
  takes: string,
  fields: readonly DataField[],
  toInput: (input: DataInput) => Record<string, unknown> = (input) => input,
): DataSet {
  const researchTool = researchToolNamed(tool);
  return {
    about,
    takes,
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
  "sp500",
  "filings",
  "filing_document",
  "financial_facts",
  "insider_trades",
  "institutional_holdings",
] as const;

export type DataSetName = (typeof DATA_SET_NAMES)[number];

export const DATA_SETS: Record<DataSetName, DataSet> = {
  prices,
  sp500: research(
    "get_index_members",
    "the S&P 500's companies, each with its name and GICS sector, from State Street's daily holdings files.",
    "sector (one GICS sector, such as Energy) is optional.",
    ["sector"],
  ),
  filings: {
    about:
      "a company's recent SEC filings, newest first; insider forms are left out unless you name them in forms.",
    takes:
      "symbols (one company); forms, from, to and limit (default 40, maximum 200) are optional. Given only symbols and accession, it lists the files in that filing. The list of filings is fetched anew on every call.",
    fields: ["symbols", "forms", "from", "to", "limit", "accession"],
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
          }),
          context,
        );
      }
      const others = (["forms", "from", "to", "limit"] as const)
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
    "symbols (one company); from (default 90 days back) and to are optional. It is fetched anew on every call.",
    ["symbols", "from", "to"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      from: input.from,
      before: dayAfter(input.to),
    }),
  ),
  institutional_holdings: research(
    "get_institutional_holdings",
    "the SEC's Form 13F data set for one quarter end, as tab-separated files in the research folder, with a guide to reading them.",
    "period (the last day of a quarter; default the latest published) and symbols (up to 20, to get each one's CUSIP) are optional.",
    ["period", "symbols"],
  ),
};
