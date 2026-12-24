import { readFileSync } from "node:fs";
import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { ResearchError } from "#src/research/research-error.ts";
import { absolutePath } from "#src/research/research-file.ts";
import { researchToolNamed } from "#src/research/research-tools.ts";
import type { ResearchContext } from "#src/research/types.ts";
import type { ServerAnswer } from "./server-client.ts";

/** How `get_data` calls the server: `ServerClient`, or a stand-in in a test. */
export interface ServerCaller {
  call: (
    tool: "get_bars" | "refresh_data",
    input: unknown,
    agentId: string,
  ) => Promise<ServerAnswer>;
}

export interface DataContext extends ResearchContext {
  server: ServerCaller;
  agentId: string;
  /** Whether the caller can open the files that a dataset saves. A sub-agent has no shell, so it cannot. */
  opensFiles: boolean;
}

const text = z.string();
const texts = z.array(z.string());

/** Every field that any dataset takes. All are optional here, and each dataset checks the fields it takes. */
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
  part: z.number().int().positive().optional(),
};

export type DataField = keyof typeof DATA_FIELDS;
export type DataInput = {
  [K in DataField]?: z.output<(typeof DATA_FIELDS)[K]>;
};

/** Thrown when a dataset's own schema rejects an input. `issues` uses the field names that the caller gave. */
export class DataInputError extends Error {
  readonly issues: string;

  constructor(issues: string) {
    super(issues);
    this.name = "DataInputError";
    this.issues = issues;
  }
}

export interface DataSet {
  /** What the dataset holds, for the tool's description. */
  about: string;
  /** The fields it takes, in words, for the tool's description and the error messages. */
  takes: string;
  /** Where the data comes from and how far to trust it. Set only when the description names no source. */
  source?: string;
  fields: readonly DataField[];
  run: (input: DataInput, context: DataContext) => Promise<unknown>;
  /**
   * For data to compute on: the answers to inputs that `when` accepts are
   * saved whole as a file, and the agent gets `summary` of each in its place,
   * whatever its size. Every other answer is given whole.
   */
  saved?: SavedAnswer;
  /** The data itself, for a dataset whose `run` answers with the path of a file. */
  whole?: (answer: Answer, context: DataContext) => Answer;
  /** The dataset is only files, too large to give in an answer. */
  onlyFiles?: true;
}

type Answer = Record<string, unknown>;

interface SavedAnswer {
  when: (input: DataInput) => boolean;
  summary: (answer: Answer) => Answer;
}

/** Maps the input names of the research tools to the `get_data` field names that the caller used, for the error messages. */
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

/** The one symbol for a dataset that covers a single company. */
function oneSymbol(symbols: readonly string[] | undefined): string | undefined {
  if (symbols !== undefined && symbols.length > 1) {
    throw new DataInputError(
      "symbols: give one company; ask once for each company",
    );
  }
  return symbols?.[0];
}

/** `to` is the last day that the caller wants. The sources take an end date that is not included, so this returns the day after `to`. */
function dayAfter(to: string | undefined): string | undefined {
  if (to === undefined || !z.iso.date().safeParse(to).success) return to;
  return addDays(to, 1);
}

const YAHOO_PRICES =
  "Sourced from Yahoo Finance. The portfolio is marked at these closes. When a close is wrong, it is corrected, and the trade log shows each correction.";

function research(
  tool: string,
  about: string,
  takes: string,
  fields: readonly DataField[],
  toInput: (input: DataInput) => Record<string, unknown> = (input) => input,
  saved?: SavedAnswer,
): DataSet {
  const researchTool = researchToolNamed(tool);
  return {
    about,
    takes,
    fields,
    run: (input, context) =>
      researchTool.run(check(researchTool.input, toInput(input)), context),
    saved,
  };
}

const always = () => true;

const pricesAnswer = z.looseObject({
  bars: z.record(z.string(), z.array(z.looseObject({ date: z.string() }))),
  coverage: z
    .record(z.string(), z.looseObject({ fetchedAt: z.string() }))
    .optional(),
  splits: z.record(z.string(), z.array(z.unknown())),
  dividends: z.array(
    z.looseObject({
      symbol: z.string(),
      exDate: z.string(),
      amount: z.number(),
    }),
  ),
});

/** One entry for each symbol: its bars and dividends counted, with the last of each, and its splits. */
function pricesSummary(answer: Answer): Answer {
  const { bars, coverage, splits, dividends, ...rest } =
    pricesAnswer.parse(answer);
  return {
    ...rest,
    symbols: Object.fromEntries(
      Object.entries(bars).map(([symbol, list]) => {
        const paid = dividends
          .filter((dividend) => dividend.symbol === symbol)
          .sort((a, b) => a.exDate.localeCompare(b.exDate));
        const lastPaid = paid.at(-1);
        return [
          symbol,
          {
            bars: list.length,
            firstDate: list.at(0)?.date ?? null,
            lastBar: list.at(-1) ?? null,
            fetchedAt: coverage?.[symbol]?.fetchedAt ?? null,
            splits: splits[symbol] ?? [],
            dividends: paid.length,
            lastDividend:
              lastPaid === undefined
                ? null
                : { exDate: lastPaid.exDate, amount: lastPaid.amount },
          },
        ];
      }),
    ),
  };
}

const insiderFilings = z
  .array(
    z.looseObject({
      filedOn: z.string(),
      transactions: z.array(z.unknown()),
    }),
  )
  .optional();

function filingsCount(filings: z.output<typeof insiderFilings>) {
  if (filings === undefined) return undefined;
  return {
    count: filings.length,
    transactions: filings.reduce(
      (sum, filing) => sum + filing.transactions.length,
      0,
    ),
    newestFiledOn: filings.at(0)?.filedOn ?? null,
  };
}

/** The insider filings as counts; the rest of the answer as it is. */
function insiderTradesSummary({
  filings,
  filingsAsOwner,
  ...rest
}: Answer): Answer {
  return {
    ...rest,
    filings: filingsCount(insiderFilings.parse(filings)),
    filingsAsOwner: filingsCount(insiderFilings.parse(filingsAsOwner)),
  };
}

const factsByConcept = z.array(
  z.looseObject({
    taxonomy: z.string(),
    concept: z.string(),
    label: z.string().nullable(),
    units: z.array(z.looseObject({ points: z.array(z.unknown()) })),
  }),
);

/** Each concept's units with the number of their points in place of the points; the rest of the answer as it is. */
function financialFactsSummary({ facts, ...rest }: Answer): Answer {
  return {
    ...rest,
    facts: factsByConcept
      .parse(facts)
      .map(({ taxonomy, concept, label, units }) => ({
        taxonomy,
        concept,
        label,
        units: units.map(({ points, ...unit }) => ({
          ...unit,
          pointsSince: points.length,
        })),
      })),
  };
}

function serverBody(answer: ServerAnswer): unknown {
  // A body that is not JSON is an error page from the server. It can contain
  // paths in the server's code, so the agent never sees it.
  if (typeof answer.body === "string") {
    throw new Error(
      "The server answered a data read with a body that is not JSON.",
    );
  }
  if (!answer.ok && answer.status >= 500) {
    throw new Error(
      `The server failed on a data read with ${String(answer.status)}.`,
    );
  }
  if (!answer.ok) {
    const denial = z
      .object({ error: z.object({ code: z.string(), message: z.string() }) })
      .safeParse(answer.body);
    throw denial.success
      ? new ResearchError(denial.data.error.code, denial.data.error.message)
      : new ResearchError(
          "unavailable",
          "The data couldn't be loaded just now. Try again, or carry on without it.",
        );
  }
  return answer.body;
}

const filingDocument = z.looseObject({
  company: z.unknown(),
  accession: z.string(),
  document: z.string(),
  url: z.string(),
  fetchedAt: z.string(),
  textFile: z.string(),
});

function wholeFilingDocument(answer: Answer, { dir }: DataContext): Answer {
  const { company, accession, document, url, fetchedAt, textFile } =
    filingDocument.parse(answer);
  const text = readFileSync(absolutePath(dir, textFile), "utf8");
  return { company, accession, document, url, fetchedAt, text };
}

const objectBody = z.record(z.string(), z.unknown());

const prices: DataSet = {
  about:
    "daily price bars with dividends and stock splits, unadjusted (as traded on each date). They are saved as a file, and the result gives for each symbol its number of bars, first date, last bar, splits, number of dividends and last dividend.",
  takes: "symbols; from and to are optional.",
  source: YAHOO_PRICES,
  fields: ["symbols", "from", "to", "refresh"],
  run: async (input, { server, agentId }) => {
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
            serverBody(
              await server.call(
                "refresh_data",
                { symbols: input.symbols },
                agentId,
              ),
            ),
          ).data?.failures ?? [])
      : [];
    const prices = objectBody.parse(
      serverBody(await server.call("get_bars", range, agentId)),
    );
    return {
      ...prices,
      ...(refreshFailures.length === 0 ? {} : { refreshFailures }),
    };
  },
  saved: { when: always, summary: pricesSummary },
};

/** The datasets of `get_data`, in the order that the description lists them. */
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
      "symbols (one company); forms, from, to and limit (default 40, maximum 200) are optional. When you give only symbols and accession, it lists the files in that filing. The list of filings is fetched again on every call.",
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
  filing_document: {
    ...research(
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
    whole: wholeFilingDocument,
  },
  financial_facts: research(
    "get_financial_facts",
    "a company's XBRL financial data from the SEC: the concepts it reports, or the values of up to 20 concepts. The values are saved as a file, and the result gives each concept's units with the number of their points.",
    "symbols (one company); concepts (such as us-gaap:NetIncomeLoss), search (to find concepts, such as revenue) and from (default three years back) are optional.",
    ["symbols", "concepts", "search", "from", "refresh"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      concepts: input.concepts,
      search: input.search,
      since: input.from,
      refresh: input.refresh,
    }),
    {
      when: (input) => input.concepts !== undefined,
      summary: financialFactsSummary,
    },
  ),
  insider_trades: research(
    "get_insider_trades",
    "insider trades in a company's shares, from Form 4 filings made between two dates. They are saved as a file, and the result gives the number of filings and of trades.",
    "symbols (one company); from (default 90 days back) and to are optional. The data is fetched again on every call.",
    ["symbols", "from", "to"],
    (input) => ({
      symbol: oneSymbol(input.symbols),
      from: input.from,
      before: dayAfter(input.to),
    }),
    { when: always, summary: insiderTradesSummary },
  ),
  institutional_holdings: {
    ...research(
      "get_institutional_holdings",
      "the SEC's Form 13F data set for one quarter end, as tab-separated files in the research folder, with a guide to reading them.",
      "period (the last day of a quarter; default the latest published) and symbols (up to 20, to get each one's CUSIP) are optional.",
      ["period", "symbols"],
    ),
    onlyFiles: true,
  },
};
