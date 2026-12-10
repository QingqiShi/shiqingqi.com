import { eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  confirmedSplits,
  tradeLogEntries,
} from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadDividendBasis } from "../ledger/load-waiting-dividends.ts";
import { replayLedger } from "../ledger/replay-ledger.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { sharesHeldAtOpen } from "../ledger/waiting-dividends.ts";
import { getSplits } from "../market/get-splits.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { entryKey } from "./entry-key.ts";
import { dividendData, dividendLine } from "./record-dividend.ts";
import { spinOffLine } from "./record-spin-off.ts";
import {
  dataOfSplit,
  sameRatio,
  splitCashKey,
  splitLine,
} from "./record-split.ts";

/**
 * Regenerates, from the current book, the trade log entries of every recorded
 * dividend, split answer and spin-off, and the notes of their cash entries.
 * These texts state share counts, and a change to an earlier entry can
 * change those counts. The amounts that the user entered stay as they are.
 * Call it inside the transaction, at the end of any write by the user that
 * can change share counts.
 */
export async function rewriteBookLines(
  tx: FundDb,
  { language, today }: { language: ReportLanguage; today: string },
): Promise<void> {
  const lines = await tx
    .select()
    .from(tradeLogEntries)
    .where(inArray(tradeLogEntries.kind, ["dividend", "split", "spin_off"]));
  const lineOf = new Map(
    lines.flatMap((line) =>
      line.entryKey === null ? [] : [[line.entryKey, line] as const],
    ),
  );
  const rewrite = async (
    key: string,
    next: { summary: string; rationale: string },
  ) => {
    const line = lineOf.get(key);
    if (
      line === undefined ||
      (line.summary === next.summary && line.rationale === next.rationale)
    ) {
      return;
    }
    await tx
      .update(tradeLogEntries)
      .set({ summary: next.summary, rationale: next.rationale })
      .where(eq(tradeLogEntries.id, line.id));
  };
  const setNote = async (
    entry: { id: string; note: string | null },
    note: string,
  ) => {
    if (entry.note === note) return;
    await tx
      .update(cashEntries)
      .set({ note })
      .where(eq(cashEntries.id, entry.id));
  };

  const cashRows = await tx.select().from(cashEntries);
  const dividendRows = cashRows.filter((row) => row.kind === "dividend");
  if (dividendRows.length > 0) {
    const basis = await loadDividendBasis(tx, { asOf: today });
    for (const row of dividendRows) {
      const { symbol, exDate } = row;
      if (symbol === null || exDate === null) continue;
      const shares = sharesHeldAtOpen(basis.holdings, symbol, exDate);
      if (shares <= 0) continue;
      const tax = row.taxWithheldUsd ?? 0;
      const line = dividendLine(
        language,
        {
          symbol,
          exDate,
          gross: roundCents(row.amountUsd + tax),
          tax,
          receivedOn: row.date,
        },
        { shares, data: dividendData(basis, { symbol, exDate, today }) },
      );
      await rewrite(entryKey.dividend(symbol, exDate), line);
      await setNote(row, line.note);
    }
  }

  const ledger = await loadLedger(tx);
  const answers = await tx.select().from(confirmedSplits);
  if (answers.length > 0) {
    const { splitOutcomes } = replayLedger({
      ...ledger,
      cashEntries: [],
      asOf: today,
    });
    const dataSplits = await getSplits(
      tx,
      [...new Set(answers.map((answer) => answer.symbol))],
      { before: addDays(today, 1) },
    );
    for (const answer of answers) {
      const { symbol, date } = answer;
      const data = dataSplits.find(
        (split) => split.symbol === symbol && split.date === date,
      );
      const notAtBroker =
        answer.numerator === answer.denominator &&
        (data === undefined || data.numerator !== data.denominator);
      const outcome = splitOutcomes.find(
        (split) => split.symbol === symbol && split.date === date,
      );
      const line = splitLine(
        language,
        {
          symbol,
          date,
          numerator: notAtBroker ? (data?.numerator ?? 1) : answer.numerator,
          denominator: notAtBroker
            ? (data?.denominator ?? 1)
            : answer.denominator,
          cashUsd: answer.cashUsd,
          notAtBroker,
        },
        {
          before: outcome?.sharesBefore ?? 0,
          after: outcome?.sharesAfter ?? 0,
          fraction: outcome?.fractionalShares ?? 0,
        },
        notAtBroker || sameRatio(answer, data)
          ? undefined
          : dataOfSplit(dataSplits, {
              symbol,
              date,
              answered: new Set(
                answers
                  .filter((other) => other.symbol === symbol)
                  .map((other) => other.date),
              ),
            }),
      );
      await rewrite(entryKey.split(symbol, date), line);
      const cash = cashRows.find(
        (row) => row.dedupeKey === splitCashKey(symbol, date),
      );
      if (cash) await setNote(cash, line.cashNote);
    }
  }

  for (const spinOff of ledger.spinOffs) {
    await rewrite(
      entryKey.spinOff(spinOff.parentSymbol, spinOff.date, spinOff.newSymbol),
      spinOffLine(
        language,
        spinOff,
        sharesHeldAtOpen(ledger, spinOff.parentSymbol, spinOff.date),
      ),
    );
  }
}
