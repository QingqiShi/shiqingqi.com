import { z } from "zod";
import { asRecord } from "./as-record.ts";

/** One row of the financial statements, in the financial currency. */
export interface StatementRow {
  /** The last day of the period, `YYYY-MM-DD`. */
  periodEnd: string;
  dilutedEps: number | null;
  revenue: number | null;
  netIncome: number | null;
  /** The diluted average number of shares in the period. */
  dilutedShares: number | null;
  freeCashFlow: number | null;
  ebitda: number | null;
  totalDebt: number | null;
  cash: number | null;
  commonStockEquity: number | null;
}

export interface Fundamentals {
  quoteCurrency: string | null;
  /** The last price. */
  price: number | null;
  marketCap: number | null;
  financialCurrency: string | null;
  /** The consensus EPS of the next fiscal year, in the financial currency. */
  forwardEps: number | null;
  pegRatio: number | null;
  /** Fractions. */
  dividendYield: number | null;
  returnOnEquity: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  earningsGrowth: number | null;
  /** A percentage: 126 is debt of 1.26 times the equity. */
  debtToEquityPct: number | null;
  analystTargetMean: number | null;
  analystRecommendation: string | null;
  /** ISO instants. */
  earningsDates: string[];
  exDividendDate: string | null;
  /** Each list is oldest first. */
  quarterly: StatementRow[];
  annual: StatementRow[];
  /** Trailing twelve months, at each period end. */
  trailing: StatementRow[];
}

const statementRowsSchema = z.array(
  z.looseObject({ date: z.union([z.number(), z.string()]) }),
);

const fundamentalsSchema = z.object({
  summary: z.looseObject({}),
  quarterly: z.unknown(),
  annual: z.unknown(),
  trailing: z.unknown(),
});

/** A number as the library gives it, also when it kept the source's `{ raw, fmt }`. */
function finite(value: unknown): number | null {
  const raw = asRecord(value)?.raw ?? value;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

/** An instant as the library gives it: an ISO text, or seconds since the epoch, also as `{ raw, fmt }`. */
function instant(value: unknown): string | null {
  const raw = asRecord(value)?.raw ?? value;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw * 1000).toISOString();
  }
  if (typeof raw !== "string") return null;
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function toStatementRows(raw: unknown): StatementRow[] {
  return statementRowsSchema
    .parse(raw)
    .flatMap((row): StatementRow[] => {
      const periodEnd = instant(row.date)?.slice(0, 10);
      if (periodEnd === undefined) return [];
      return [
        {
          periodEnd,
          dilutedEps: finite(row.dilutedEPS),
          revenue: finite(row.totalRevenue),
          netIncome: finite(row.netIncome),
          dilutedShares: finite(row.dilutedAverageShares),
          freeCashFlow: finite(row.freeCashFlow),
          ebitda: finite(row.EBITDA),
          totalDebt: finite(row.totalDebt),
          cash:
            finite(row.cashCashEquivalentsAndShortTermInvestments) ??
            finite(row.cashAndCashEquivalents),
          commonStockEquity: finite(row.commonStockEquity),
        },
      ];
    })
    .filter((row) =>
      Object.values(row).some((value) => typeof value === "number"),
    )
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
}

/**
 * The earnings statements and key figures of a stored answer of the
 * provider: the JSON of its summary and of its quarterly, annual and
 * trailing statements. Throws when the text does not have that shape.
 */
export function parseFundamentals(body: string): Fundamentals {
  const raw = fundamentalsSchema.parse(JSON.parse(body));
  const summaryModule = (name: string) => asRecord(raw.summary[name]);
  const price = summaryModule("price");
  const financialData = summaryModule("financialData");
  const summaryDetail = summaryModule("summaryDetail");
  const calendarEvents = summaryModule("calendarEvents");
  const trend = asRecord(summaryModule("earningsTrend"))?.trend;
  const nextYear = Array.isArray(trend)
    ? trend.map(asRecord).find((item) => item?.period === "+1y")
    : undefined;
  const recommendation = text(financialData?.recommendationKey);
  const earningsDates = asRecord(calendarEvents?.earnings)?.earningsDate;
  return {
    quoteCurrency: text(price?.currency),
    price: finite(price?.regularMarketPrice),
    marketCap: finite(price?.marketCap),
    financialCurrency: text(financialData?.financialCurrency),
    // `defaultKeyStatistics.forwardEps` is this estimate converted to the
    // price currency at an old rate, so this takes the source.
    forwardEps: finite(asRecord(nextYear?.earningsEstimate)?.avg),
    pegRatio: finite(summaryModule("defaultKeyStatistics")?.pegRatio),
    dividendYield: finite(summaryDetail?.dividendYield),
    returnOnEquity: finite(financialData?.returnOnEquity),
    profitMargin: finite(financialData?.profitMargins),
    revenueGrowth: finite(financialData?.revenueGrowth),
    earningsGrowth: finite(financialData?.earningsGrowth),
    debtToEquityPct: finite(financialData?.debtToEquity),
    analystTargetMean: finite(financialData?.targetMeanPrice),
    analystRecommendation:
      recommendation && recommendation !== "none" ? recommendation : null,
    earningsDates: Array.isArray(earningsDates)
      ? earningsDates.flatMap((date) => instant(date) ?? [])
      : [],
    exDividendDate:
      instant(calendarEvents?.exDividendDate) ??
      instant(summaryDetail?.exDividendDate),
    quarterly: toStatementRows(raw.quarterly),
    annual: toStatementRows(raw.annual),
    trailing: toStatementRows(raw.trailing),
  };
}
