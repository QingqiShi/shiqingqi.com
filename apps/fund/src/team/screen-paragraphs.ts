import { existsSync } from "node:fs";
import { z } from "zod";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import {
  SCREEN_MEASURES,
  type ScreenMeasure,
} from "#src/fund/runner/runner-tool-inputs.ts";
import {
  absolutePath,
  researchFile,
  writeAtomically,
} from "#src/research/research-file.ts";

const NEW_YORK = "America/New_York";
const FOLDER = "screen";

const screenCase = z.object({
  decision: z.enum(["own", "watch", "pass"]),
});

const nullableNumber = z.number().nullable();

/** A stock as `get_screen` gives it: its market figures, and whether the fund holds it and what its current case says. */
const screenRow = z.object({
  symbol: z.string(),
  name: z.string(),
  marketValueUsd: nullableNumber,
  price: z.number(),
  movePct: z.number(),
  yearMovePct: nullableNumber,
  trailingPe: nullableNumber,
  forwardPe: nullableNumber,
  fiftyTwoWeekHigh: nullableNumber,
  fiftyTwoWeekLow: nullableNumber,
  averageDailyVolume3Month: nullableNumber,
  priceToBook: nullableNumber,
  epsTrailingTwelveMonths: nullableNumber,
  held: z.boolean(),
  case: screenCase.nullable(),
});
type ScreenRow = z.infer<typeof screenRow>;

const condition = z.object({
  measure: z.enum(SCREEN_MEASURES),
  above: nullableNumber,
  below: nullableNumber,
});
type Condition = z.infer<typeof condition>;

const list = z.object({ stocks: z.array(screenRow), total: z.number() });
type List = z.infer<typeof list>;

/** The fund's screen as `get_screen` gives it. */
const screenSchema = z.object({
  criteria: z
    .object({
      writtenOn: z.string(),
      conditions: z.array(condition),
      moverMovePct: z.number(),
      moverMinMarketValueUsd: z.number(),
      reason: z.string(),
    })
    .nullable(),
  lists: z
    .object({
      sessionDate: z.string().nullable(),
      standing: list,
      movers: list,
    })
    .nullable(),
});

type Unit = "pct" | "usd" | { times: string };

/** How each measure reads in a sentence: what it is of, and its unit. */
const MEASURES: Record<ScreenMeasure, { subject: string; unit: Unit }> = {
  market_value_usd: { subject: "market value", unit: "usd" },
  return_on_capital_pct: { subject: "return on capital", unit: "pct" },
  return_on_equity_pct: { subject: "return on equity", unit: "pct" },
  gross_margin_pct: { subject: "gross margin", unit: "pct" },
  ebitda_margin_pct: { subject: "EBITDA margin", unit: "pct" },
  net_margin_pct: { subject: "net margin", unit: "pct" },
  revenue_growth_pct: { subject: "revenue growth", unit: "pct" },
  quarterly_revenue_growth_pct: {
    subject: "revenue growth of the latest quarter",
    unit: "pct",
  },
  eps_growth_pct: { subject: "growth of earnings per share", unit: "pct" },
  ev_to_ebit: { subject: "enterprise value", unit: { times: "EBIT" } },
  ev_to_ebitda: { subject: "enterprise value", unit: { times: "EBITDA" } },
  ev_to_revenue: { subject: "enterprise value", unit: { times: "revenue" } },
  price_to_earnings: { subject: "price", unit: { times: "earnings" } },
  price_to_book: { subject: "price", unit: { times: "book value" } },
  net_debt_to_ebitda: { subject: "net debt", unit: { times: "EBITDA" } },
  year_change_pct: { subject: "price move over 52 weeks", unit: "pct" },
};

/** `USD 1.5bn`, `USD 250m`. */
function amount(usd: number): string {
  const [scaled, suffix] = usd >= 1e9 ? [usd / 1e9, "bn"] : [usd / 1e6, "m"];
  const figure =
    scaled >= 10 || Number.isInteger(scaled)
      ? Math.round(scaled).toLocaleString("en-US")
      : scaled.toFixed(1);
  return `USD ${figure}${suffix}`;
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

function stocks(n: number): string {
  return `${count(n)} ${n === 1 ? "stock" : "stocks"}`;
}

/** `return on capital above 20%`, `enterprise value between 0 and 25 times EBIT`. */
function conditionText({ measure, above, below }: Condition): string {
  const { subject, unit } = MEASURES[measure];
  const value = (n: number) =>
    unit === "pct" ? `${String(n)}%` : unit === "usd" ? amount(n) : String(n);
  const times = typeof unit === "object" ? ` times ${unit.times}` : "";
  if (above !== null && below !== null) {
    return `${subject} between ${value(above)} and ${value(below)}${times}`;
  }
  return above !== null
    ? `${subject} above ${value(above)}${times}`
    : `${subject} below ${value(below ?? 0)}${times}`;
}

function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?。！？]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** The held stocks and the stocks with a case among `rows`, by symbol, with no other words about them. */
function among(rows: readonly ScreenRow[]): string {
  const symbols = (keep: (row: ScreenRow) => boolean) =>
    rows.filter(keep).map((row) => row.symbol);
  const unheld = (decision: "own" | "watch" | "pass") =>
    symbols((row) => !row.held && row.case?.decision === decision);
  const parts = [
    ["you hold", symbols((row) => row.held)],
    ["your case says own on", unheld("own")],
    ["you watch", unheld("watch")],
    ["you passed on", unheld("pass")],
  ] as const;
  const named = parts.filter(([, list]) => list.length > 0);
  return named.length === 0
    ? ""
    : ` Among them ${named.map(([lead, list]) => `${lead} ${list.join(", ")}`).join("; ")}.`;
}

function listLine(
  lead: string,
  { stocks: rows, total }: List,
  largest: string,
): string {
  if (total === 0) return `${lead}: no stock today.`;
  const cut =
    rows.length < total
      ? ` The file holds the ${count(rows.length)} ${largest}.`
      : "";
  return `${lead}: ${stocks(total)}.${among(rows)}${cut}`;
}

/** The stock's market figures, without what the team holds or judged. */
function marketFigures({ held: _held, case: _case, ...figures }: ScreenRow) {
  return figures;
}

/** `2026-12-18-0931`, the date and time of `at` in New York; a later run in the same minute adds `-2`, `-3`. */
function fileName(dir: string, at: Date): string {
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: NEW_YORK,
  })
    .format(at)
    .replace(":", "");
  const base = `${exchangeDate(at, NEW_YORK)}-${time}`;
  for (let n = 1; ; n++) {
    const file = researchFile(
      [FOLDER],
      `${n === 1 ? base : `${base}-${String(n)}`}.json`,
    );
    if (!existsSync(absolutePath(dir, file))) return file;
  }
}

/**
 * The fund's screen for the portfolio manager, from the answer of
 * `get_screen`, for the first message and for the answer to `get_screen`
 * alike. It saves both lists in a new file in the research folder, with the
 * market figures of each stock and the conditions that found them, but not
 * the reason for the conditions, which stocks the fund holds or any case,
 * because the sub-agents can read that folder. The paragraphs say what the
 * file does not: the conditions and their reason, how many stocks each list
 * has, which of them the fund holds or has a case on, and where the file is.
 * They list no stock otherwise.
 */
export async function screenParagraphs(
  answer: unknown,
  { dir, ranAt }: { dir: string; ranAt: Date },
): Promise<string[]> {
  const { criteria, lists } = screenSchema.parse(answer);
  if (criteria === null) {
    return [
      "The fund's screen has no conditions yet. The fund runs the screen before every session with the conditions that you set, and saves the stocks that pass them and the stocks that moved sharply as a file. Set the conditions with write_screen, then run the screen with get_screen.",
    ];
  }
  const conditions = `Your conditions, set on ${criteria.writtenOn}: ${criteria.conditions.map(conditionText).join("; ")}. Your reason: ${sentence(criteria.reason)}`;
  if (lists === null) {
    return [
      "The fund's screen could not be read for this session: the market data source did not answer it.",
      conditions,
    ];
  }
  const file = fileName(dir, ranAt);
  await writeAtomically(
    absolutePath(dir, file),
    JSON.stringify(
      {
        ranAt: ranAt.toISOString(),
        sessionDate: lists.sessionDate,
        conditions: criteria.conditions,
        movers: {
          movePct: criteria.moverMovePct,
          minMarketValueUsd: criteria.moverMinMarketValueUsd,
        },
        passing: {
          total: lists.standing.total,
          stocks: lists.standing.stocks.map(marketFigures),
        },
        moved: {
          total: lists.movers.total,
          stocks: lists.movers.stocks.map(marketFigures),
        },
      },
      null,
      1,
    ),
    ranAt,
  );
  const session =
    lists.sessionDate === null
      ? "the latest trading session"
      : `the trading session of ${lists.sessionDate}`;
  const floor =
    criteria.moverMinMarketValueUsd > 0
      ? `, with a market value above ${amount(criteria.moverMinMarketValueUsd)}`
      : "";
  return [
    "The fund's screen of the stocks listed on the NYSE and Nasdaq. The fund runs it before every session with the conditions that you set and saves every stock that passes them as a file, whatever you decided about it before. The figures come from the market data source and are not checked, so a stock in the file has passed a filter and nothing more.",
    conditions,
    listLine("Passes your conditions", lists.standing, "largest"),
    listLine(
      `Moved ${String(criteria.moverMovePct)}% or more in ${session}${floor}`,
      lists.movers,
      "largest moves",
    ),
    `Both lists are in the research folder at ${file}, with each stock's figures. Read the file with bash, for example with python3: it is the only place that names every stock. The files of earlier runs are in the same folder.`,
  ];
}
