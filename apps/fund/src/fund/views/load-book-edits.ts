import { and, eq, inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { entryKey, type EntryRef } from "../desk/entry-key.ts";
import { sameRatio } from "../desk/record-split.ts";
import { cashEntries, confirmedSplits, spinOffs } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { optionalInstrumentOf } from "../ledger/instrument-of.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { replayLedger, splitShares } from "../ledger/replay-ledger.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { getSplits } from "../market/get-splits.ts";
import type { Instrument } from "../types.ts";
import type { FillFormOrder } from "./fill-form.ts";
import type { FillEdit } from "./load-fill-edits.ts";

/** A recorded dividend, with the values that its edit form starts with. In USD. */
export interface DividendEdit {
  symbol: string;
  exDate: string;
  gross: number;
  tax: number;
  receivedOn: string;
  /** The latest date that the form accepts. */
  today: string;
}

/** A confirmed split, with the values that its edit form starts with: the split in the price data, the shares that the book held, and the user's answer (`notAtBroker` when the broker did not apply the split). */
export interface SplitEdit {
  symbol: string;
  date: string;
  /** The ratio in the price data. */
  numerator: number;
  denominator: number;
  sharesBefore: number;
  /** The whole shares that result from applying the data's ratio to `sharesBefore`. */
  sharesAfter: number;
  fractionalShares: number;
  answer: "applied" | "notAtBroker";
  /** The cash recorded for the fractional share. */
  cashUsd: number;
}

/** A split that the user entered with their own ratio, with the values that its edit form starts with. */
export interface OwnSplitEdit {
  symbol: string;
  date: string;
  numerator: number;
  denominator: number;
  /** The cash recorded for the fractional share. */
  cashUsd: number;
  /** The latest date that the form accepts. */
  today: string;
}

/** A recorded spin-off, with the values that its edit form starts with. */
export interface SpinOffEdit {
  parentSymbol: string;
  date: string;
  newSymbol: string;
  /** The new company's name. */
  name: string;
  shares: number;
  cashUsd: number;
  /** The stocks that can be chosen as the parent: the recorded parent and the stocks the fund holds. */
  parents: { symbol: string; name: string }[];
  /** The latest date that the form accepts. */
  today: string;
}

/** The edit form that lets the user change a trade log entry, by the kind of the entry. */
export type EntryEdit =
  | { kind: "fill"; fill: FillEdit }
  | { kind: "lateFill"; order: FillFormOrder }
  | { kind: "dividend"; dividend: DividendEdit }
  | { kind: "split"; split: SplitEdit }
  | { kind: "ownSplit"; split: OwnSplitEdit }
  | { kind: "spinOff"; spinOff: SpinOffEdit };

/** The edit form of each recorded dividend, confirmed split and spin-off that `refs` names, keyed by the `entryKey` of its trade log entry. */
export async function loadBookEdits(
  db: FundDb,
  {
    today,
    refs,
    instruments,
  }: { today: string; refs: readonly EntryRef[]; instruments: Instrument[] },
): Promise<Map<string, EntryEdit>> {
  const edits = new Map<string, EntryEdit>();
  const paid = refs.filter((ref) => ref.kind === "dividend");
  const split = refs.filter((ref) => ref.kind === "split");
  const spunOff = refs.filter((ref) => ref.kind === "spin_off");
  const dividendRows =
    paid.length === 0
      ? []
      : await db
          .select()
          .from(cashEntries)
          .where(
            and(
              eq(cashEntries.kind, "dividend"),
              inArray(
                cashEntries.symbol,
                paid.map((ref) => ref.symbol),
              ),
              inArray(
                cashEntries.exDate,
                paid.map((ref) => ref.exDate),
              ),
            ),
          );
  for (const row of dividendRows) {
    if (row.symbol === null || row.exDate === null) continue;
    const tax = row.taxWithheldUsd ?? 0;
    edits.set(entryKey.dividend(row.symbol, row.exDate), {
      kind: "dividend",
      dividend: {
        symbol: row.symbol,
        exDate: row.exDate,
        gross: roundCents(row.amountUsd + tax),
        tax,
        receivedOn: row.date,
        today,
      },
    });
  }

  const answers =
    split.length === 0
      ? []
      : await db
          .select()
          .from(confirmedSplits)
          .where(
            inArray(
              confirmedSplits.symbol,
              split.map((ref) => ref.symbol),
            ),
          );
  if (answers.length > 0) {
    const { splitOutcomes } = replayLedger({
      ...(await loadLedger(db)),
      cashEntries: [],
      asOf: today,
    });
    const dataSplits = await getSplits(
      db,
      [...new Set(answers.map((answer) => answer.symbol))],
      { before: addDays(today, 1) },
    );
    for (const answer of answers) {
      const data = dataSplits.find(
        (split) => split.symbol === answer.symbol && split.date === answer.date,
      );
      const sharesBefore =
        splitOutcomes.find(
          (split) =>
            split.symbol === answer.symbol && split.date === answer.date,
        )?.sharesBefore ?? 0;
      const notAtBroker =
        data !== undefined &&
        answer.numerator === answer.denominator &&
        data.numerator !== data.denominator;
      if (data === undefined || (!notAtBroker && !sameRatio(answer, data))) {
        edits.set(entryKey.split(answer.symbol, answer.date), {
          kind: "ownSplit",
          split: {
            symbol: answer.symbol,
            date: answer.date,
            numerator: answer.numerator,
            denominator: answer.denominator,
            cashUsd: answer.cashUsd,
            today,
          },
        });
        continue;
      }
      const { whole, fraction } = splitShares(
        sharesBefore,
        data.numerator / data.denominator,
      );
      edits.set(entryKey.split(answer.symbol, answer.date), {
        kind: "split",
        split: {
          symbol: answer.symbol,
          date: answer.date,
          numerator: data.numerator,
          denominator: data.denominator,
          sharesBefore,
          sharesAfter: whole,
          fractionalShares: fraction,
          answer: notAtBroker ? "notAtBroker" : "applied",
          cashUsd: answer.cashUsd,
        },
      });
    }
  }

  const instrumentFor = optionalInstrumentOf(instruments);
  const spinOffRows =
    spunOff.length === 0
      ? []
      : await db
          .select()
          .from(spinOffs)
          .where(
            inArray(
              spinOffs.parentSymbol,
              spunOff.map((ref) => ref.parentSymbol),
            ),
          );
  const held =
    spinOffRows.length === 0
      ? []
      : derivePortfolio({
          ...(await loadLedger(db)),
          cashEntries: [],
          asOf: today,
        }).positions.map((position) => position.symbol);
  for (const spinOff of spinOffRows) {
    const instrument = instrumentFor(spinOff.newSymbol);
    edits.set(
      entryKey.spinOff(spinOff.parentSymbol, spinOff.date, spinOff.newSymbol),
      {
        kind: "spinOff",
        spinOff: {
          parentSymbol: spinOff.parentSymbol,
          date: spinOff.date,
          newSymbol: spinOff.newSymbol,
          name: instrument?.name ?? spinOff.newSymbol,
          shares: spinOff.shares,
          cashUsd: spinOff.cashUsd,
          parents: [...new Set([spinOff.parentSymbol, ...held])]
            .filter((symbol) => symbol !== spinOff.newSymbol)
            .map((symbol) => ({
              symbol,
              name: instrumentFor(symbol)?.name ?? symbol,
            })),
          today,
        },
      },
    );
  }
  return edits;
}
