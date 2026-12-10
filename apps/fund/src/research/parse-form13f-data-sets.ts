import { addDays } from "../fund/ledger/add-days.ts";
import { decodeEntities } from "./decode-entities.ts";
import { secDay } from "./sec-day.ts";

// A manager files the report of a quarter within 45 days after its end.
const FILING_DAYS = 45;
const LINK =
  /<a\b[^>]*\bhref\s*=\s*"([^"]*_form13f\.zip)"[^>]*>([\s\S]*?)<\/a>/gi;
const WINDOW = /^(\d{2}[a-z]{3}\d{4})-(\d{2}[a-z]{3}\d{4})_form13f\.zip$/i;
const QUARTER = /^(\d{4})q([1-4])_form13f\.zip$/i;

export interface Form13fDataSet {
  url: string;
  fileName: string;
  /** The link's text on the SEC's page, such as `2026 June July August 13F`. */
  label: string;
  /** The first day of the filings that the data set holds. */
  filedFrom: string;
  /** The last day of the filings that the data set holds. */
  filedTo: string;
  /** The quarter end whose reports are all due within the days of the data set; null when there is none. */
  period: string | null;
}

function lastDayOfMonth(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function filingWindow(fileName: string): { from: string; to: string } | null {
  const window = WINDOW.exec(fileName);
  if (window) {
    const from = secDay(window[1]);
    const to = secDay(window[2]);
    return from && to && from <= to ? { from, to } : null;
  }
  const quarter = QUARTER.exec(fileName);
  if (!quarter) return null;
  const year = Number(quarter[1]);
  const lastMonth = Number(quarter[2]) * 3;
  return {
    from: `${String(year)}-${String(lastMonth - 2).padStart(2, "0")}-01`,
    to: lastDayOfMonth(year, lastMonth),
  };
}

function periodOf(from: string, to: string): string | null {
  const year = Number(from.slice(0, 4));
  for (const candidateYear of [year - 1, year]) {
    for (const month of [3, 6, 9, 12]) {
      const end = lastDayOfMonth(candidateYear, month);
      if (addDays(end, 1) >= from && addDays(end, FILING_DAYS) <= to) {
        return end;
      }
    }
  }
  return null;
}

/**
 * Lists the Form 13F data sets that the SEC's page links to, newest period
 * first. The days a data set holds come from its file name, which has one of
 * two shapes: `01jun2026-31aug2026_form13f.zip` or `2023q4_form13f.zip`.
 * Throws when the page links to no data set, or to a file name of any other
 * shape.
 */
export function parseForm13fDataSets(
  html: string,
  pageUrl: string,
): Form13fDataSet[] {
  const sets = new Map<string, Form13fDataSet>();
  for (const [, href, text] of html.matchAll(LINK)) {
    const url = new URL(decodeEntities(href), pageUrl).toString();
    if (sets.has(url)) continue;
    const fileName = new URL(url).pathname.split("/").at(-1) ?? "";
    const window = filingWindow(fileName);
    if (!window) {
      throw new Error(
        `The data set ${fileName} has a name of an unknown shape.`,
      );
    }
    sets.set(url, {
      url,
      fileName,
      label: decodeEntities(text.replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim(),
      filedFrom: window.from,
      filedTo: window.to,
      period: periodOf(window.from, window.to),
    });
  }
  if (sets.size === 0) throw new Error("The page links to no data set.");
  return [...sets.values()].sort(
    (a, b) =>
      (b.period ?? "").localeCompare(a.period ?? "") ||
      b.filedFrom.localeCompare(a.filedFrom),
  );
}
