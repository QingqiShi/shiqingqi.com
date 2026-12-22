import type { FundDb } from "#src/db/types.ts";
import { DeskError } from "../desk/desk-error.ts";
import { deskText } from "../desk/desk-text.ts";
import { TRADING_TERMS } from "../trading-terms.ts";
import { derivePortfolio } from "./derive-portfolio.ts";
import { loadLedger } from "./load-ledger.ts";
import { compareFills } from "./replay-ledger.ts";
import { sharesHeldAtOpen } from "./waiting-dividends.ts";

/**
 * Replays the whole book and denies the write, naming the first entry that
 * no longer fits. An entry no longer fits when a sell takes more shares than
 * the fund could sell on its date (more than it held, or shares still in
 * their minimum holding period, counted from the entries before that sell),
 * or when a recorded spin-off or dividend is of a stock that the fund did
 * not hold at the open of its date. Call it inside the transaction of a
 * user's write that can change share counts, after the change, so that a
 * denial rolls the change back.
 */
export async function checkBook(tx: FundDb): Promise<void> {
  const ledger = await loadLedger(tx);
  const sells = ledger.fills
    .filter((fill) => fill.side === "sell")
    .sort(compareFills);
  for (const sell of sells) {
    const position = derivePortfolio({
      fills: ledger.fills.filter((fill) => compareFills(fill, sell) < 0),
      splits: ledger.splits,
      spinOffs: ledger.spinOffs,
      cashEntries: [],
      asOf: sell.filledOn,
    }).positions.find((p) => p.symbol === sell.symbol);
    const sellable = position?.sellableQuantity ?? 0;
    if (sell.quantity <= sellable) continue;
    throw new DeskError(
      409,
      deskText(({ say, day, count }) =>
        say(
          `This change would break the sale of ${count(sell.quantity)} shares of ${sell.symbol} on ${day(sell.filledOn)}. On that day the fund could then sell only ${count(sellable)} shares of ${sell.symbol}, because the other shares would be either still within the ${String(TRADING_TERMS.minHoldDays)}-day minimum holding period or not owned. Change that sale first.`,
          `这个修改会让 ${day(sell.filledOn)} 卖出 ${count(sell.quantity)} 股 ${sell.symbol} 不再成立：那天基金最多只能卖出 ${count(sellable)} 股 ${sell.symbol}，其余股票还在 ${String(TRADING_TERMS.minHoldDays)} 天持有期内，或者基金并不持有。请先修改那笔卖出。`,
        ),
      ),
    );
  }
  for (const { parentSymbol, date, newSymbol } of ledger.spinOffs) {
    if (sharesHeldAtOpen(ledger, parentSymbol, date) > 0) continue;
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `This change would break the spin-off of ${newSymbol} from ${parentSymbol} on ${day(date)}: the fund would then hold no ${parentSymbol} at the open of that day. Delete that spin-off in the trades first.`,
          `这个修改会让 ${parentSymbol} 在 ${day(date)} 分拆出 ${newSymbol} 的记录不再成立：那天开盘时基金并不持有 ${parentSymbol}。请先在买卖记录里删除那条分拆。`,
        ),
      ),
    );
  }
  for (const { kind, symbol, exDate } of ledger.cashEntries) {
    if (kind !== "dividend" || symbol === null || exDate === null) continue;
    if (sharesHeldAtOpen(ledger, symbol, exDate) > 0) continue;
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `This change would break the dividend of ${symbol} with the ex-date ${day(exDate)}: the fund would then hold no ${symbol} at the open of that day. Change that dividend to not received in the trades first.`,
          `这个修改会让 ${symbol} 除息日为 ${day(exDate)} 的股息不再成立：那天开盘时基金并不持有 ${symbol}。请先在买卖记录里把那笔股息改为未到账。`,
        ),
      ),
    );
  }
}
