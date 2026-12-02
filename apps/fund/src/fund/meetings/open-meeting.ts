import { runTransaction } from "@tuja/server-db/run-transaction";
import { desc, eq, gte, lt, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { markNotFilled } from "../desk/mark-not-filled.ts";
import {
  tellOwnerRestores,
  type RestoredFile,
} from "../files/tell-owner-restores.ts";
import { meetings, orders, runnerRequests } from "../fund-schema.ts";
import { FX_SYMBOL, MARKET_TIME_ZONE } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { bookStartingDeposit } from "../ledger/book-starting-deposit.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import type { DataFailure } from "../market/data-failure.ts";
import { ensurePrices } from "../market/ensure-prices.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { MarketProvider } from "../market/types.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import { ordersNeedingCheck } from "../orders/orders-needing-check.ts";
import {
  appendToRecord,
  PLATFORM_SPEAKER,
} from "../record/append-to-record.ts";
import { loadTeam, type TeamMember } from "../seats/load-team.ts";
import { upsertRoster, type RosterSeat } from "../seats/upsert-roster.ts";
import type { CashEntry, Meeting } from "../types.ts";
import { loadSessionKey } from "./session-keys.ts";

/** How long the answers of runner calls are kept for a resend. */
const KEEP_ANSWERS_MS = 2 * 24 * 60 * 60 * 1000;

export interface OpenedMeeting {
  meeting: Pick<Meeting, "id" | "date" | "status" | "openedAt"> & {
    /** The session's name in the runner's files (`sessionKeys`). */
    key: string;
  };
  /** True when the latest session had not closed, and this start carries it on. */
  resumed: boolean;
  /** The session that was cut off and that this start of the daily job ended, by its name in the runner's files. */
  endedCutOff: string | null;
  /** Booked now, at the first session of the fund. */
  deposit: Pick<
    CashEntry,
    "date" | "amountUsd" | "gbpAmount" | "gbpUsd"
  > | null;
  /**
   * Open orders with no result recorded for sessions before today: those
   * sessions now count as not filled, through `through`.
   */
  unrecordedOrders: {
    id: string;
    symbol: string;
    side: string;
    through: string;
  }[];
  /** The files that the owner set back to an earlier version since the team was last told. */
  restoredFiles: RestoredFile[];
  /** The team now: the fixed seats and every analyst who has not been let go. */
  team: TeamMember[];
  /** The analysts who were let go, by id and name. */
  formerAnalysts: { id: string; name: string }[];
}

/** A start of the daily job after a session already began at or after its time today: it does nothing. */
export interface AlreadyBegan {
  alreadyBegan: { key: string; openedAt: Date };
}

interface OpenOptions {
  roster: readonly RosterSeat[];
  provider: MarketProvider;
  language?: ReportLanguage;
  /** Given only by a start of the daily job: the instant of its time today. */
  dailyStartAt?: Date;
  now?: Date;
}

/** Keeps two starts from both beginning a session. */
async function lockStarts(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 3)`);
}

/**
 * Starts the team's work: carries on the latest session when it did not
 * close (it was cut off, or its run stopped without saying so), else
 * begins a new one, dated the New York date of `now`. Any number of
 * sessions can be on a date, and one runs at a time.
 * It upserts the roster and the instruments, and deletes the kept answers
 * of runner calls older than two days. The first session of the fund books
 * the starting deposit, fetching the exchange rate first when it is not
 * stored. An open order with sessions before today that the owner did not
 * answer for counts as not filled in them, as the owner decided. Nothing
 * else is done at a start: it fetches no prices but the rate the deposit
 * needs, an order past its last day reads as expired, and a reminder is
 * due from its date.
 *
 * A start of the daily job gives `dailyStartAt`, the instant of its time
 * today: when a session began at or after it, the start does nothing
 * (`AlreadyBegan`); else it always begins a new session, and a latest
 * session that did not close ends as it stands, with a note on its record.
 */
export async function openMeeting(
  db: FundDb,
  options: OpenOptions & { dailyStartAt?: undefined },
): Promise<OpenedMeeting>;
export async function openMeeting(
  db: FundDb,
  options: OpenOptions,
): Promise<OpenedMeeting | AlreadyBegan>;
export async function openMeeting(
  db: FundDb,
  {
    roster,
    provider,
    language = "zh",
    dailyStartAt,
    now = new Date(),
  }: OpenOptions,
): Promise<OpenedMeeting | AlreadyBegan> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const { say } = journalText(language);
  await upsertRoster(db, roster, now);
  await upsertInstruments(db);
  await db
    .delete(runnerRequests)
    .where(
      lt(runnerRequests.claimedAt, new Date(now.getTime() - KEEP_ANSWERS_MS)),
    );

  const firstSession =
    (await db.select({ id: meetings.id }).from(meetings).limit(1)).length === 0;
  let fxFailure: DataFailure | undefined;
  if (firstSession) {
    const { failures } = await ensurePrices(db, {
      provider,
      now,
      wants: [{ symbol: FX_SYMBOL, from: priceWindowStart(today) }],
    });
    fxFailure = failures.find((failure) => failure.symbol === FX_SYMBOL);
  }

  return runTransaction(db, async (tx) => {
    await lockStarts(tx);
    if (dailyStartAt !== undefined) {
      const began = (
        await tx
          .select()
          .from(meetings)
          .where(gte(meetings.openedAt, dailyStartAt))
          .orderBy(desc(meetings.openedAt), desc(meetings.id))
          .limit(1)
      ).at(0);
      if (began !== undefined) {
        return {
          alreadyBegan: {
            key: await loadSessionKey(tx, began),
            openedAt: began.openedAt,
          },
        };
      }
    }
    const latest = (
      await tx
        .select()
        .from(meetings)
        .orderBy(desc(meetings.openedAt), desc(meetings.id))
        .limit(1)
        .for("update")
    ).at(0);
    const notClosed = latest !== undefined && latest.status !== "closed";
    const carryOn = notClosed && dailyStartAt === undefined;
    let endedCutOff: string | null = null;
    if (notClosed && !carryOn) {
      await tx
        .update(meetings)
        .set({ status: "closed", closedAt: now, updatedAt: now })
        .where(eq(meetings.id, latest.id));
      await appendToRecord(tx, latest.id, {
        seat: PLATFORM_SPEAKER,
        kind: "closed",
        body: say(
          "This session ended here, cut off: the next session began.",
          "本次工作在中断处结束：下一次工作已经开始。",
        ),
      });
      endedCutOff = await loadSessionKey(tx, latest);
    }
    const deposit =
      latest === undefined
        ? await bookStartingDeposit(tx, today, { fetchFailure: fxFailure })
        : null;

    const meeting = carryOn
      ? (
          await tx
            .update(meetings)
            .set({ status: "open", updatedAt: now })
            .where(eq(meetings.id, latest.id))
            .returning()
        )[0]
      : (
          await tx
            .insert(meetings)
            .values({
              date: today,
              status: "open",
              openedAt: now,
              updatedAt: now,
            })
            .returning()
        )[0];

    const openOrders = await tx
      .select()
      .from(orders)
      .where(eq(orders.status, "open"))
      .for("update");
    const unrecordedOrders: OpenedMeeting["unrecordedOrders"] = [];
    for (const { order, through } of ordersNeedingCheck(openOrders, today)) {
      const marked = await markNotFilled(tx, order, through, {
        language,
        now,
        unrecorded: true,
      });
      if (marked === null) continue;
      unrecordedOrders.push({
        id: order.id,
        symbol: order.symbol,
        side: order.side,
        through: marked.checked,
      });
    }

    await appendToRecord(tx, meeting.id, {
      seat: PLATFORM_SPEAKER,
      kind: carryOn ? "resumed" : "opened",
      body: carryOn
        ? say("Work carried on.", "工作继续。")
        : say("Work began.", "工作开始。"),
    });

    return {
      meeting: {
        id: meeting.id,
        date: meeting.date,
        status: meeting.status,
        openedAt: meeting.openedAt,
        key: await loadSessionKey(tx, meeting),
      },
      resumed: carryOn,
      endedCutOff,
      deposit: deposit && {
        date: deposit.date,
        amountUsd: deposit.amountUsd,
        gbpAmount: deposit.gbpAmount,
        gbpUsd: deposit.gbpUsd,
      },
      unrecordedOrders,
      restoredFiles: await tellOwnerRestores(tx, meeting.id),
      ...(await loadTeam(tx)),
    };
  });
}
