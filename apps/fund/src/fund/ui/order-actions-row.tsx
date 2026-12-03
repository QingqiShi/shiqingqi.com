"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { formatPrice } from "../orders/format-price.ts";
import type { OrderActions } from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { FillSheet } from "./fill-sheet.tsx";
import { NoteButton, OrderNotes } from "./order-notes.tsx";

/**
 * What the owner has recorded on an order and can still do there: the
 * fills so far and the notes, a fill of the shares still open, and a note
 * for the team.
 */
export function OrderActionsRow({
  order,
}: {
  order: OrderActions & {
    id: string;
    side: "buy" | "sell";
    quantity: number;
    symbol: string;
  };
}) {
  const locale = useLocale();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { fill } = order;
  const fillLine = t({
    en: "{n} at {price} on {date}",
    zh: "{date} 成交 {n} 股，价格 {price}",
  });
  return (
    <FlowBlock css={stack.item}>
      {order.fills.length === 0 ? null : (
        <div css={stack.tight}>
          <Text as="p" look="bodySmall" weight="semibold" measure="none">
            {t({
              en: "Filled so far: {filled} of {quantity} shares",
              zh: "已成交：{quantity} 股中的 {filled} 股",
            })
              .replace("{filled}", order.filled.toLocaleString("en-GB"))
              .replace("{quantity}", order.quantity.toLocaleString("en-GB"))}
          </Text>
          {order.fills.map((recorded, index) => (
            <Text
              key={`${recorded.filledOn}:${String(index)}`}
              as="p"
              look="caption"
              tone="muted"
              measure="none"
              numeric
            >
              {fillLine
                .replace("{n}", recorded.quantity.toLocaleString("en-GB"))
                .replace("{price}", formatPrice(recorded.price))
                .replace(
                  "{date}",
                  displayDate(recorded.filledOn, locale, "weekday"),
                )}
            </Text>
          ))}
        </div>
      )}
      <OrderNotes notes={order.notes} />
      <div css={cluster.tight}>
        {fill === null ? null : (
          <Button
            look="primary"
            size="sm"
            icon={<CheckIcon weight="bold" />}
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            {order.filled === 0
              ? t({ en: "Record a fill", zh: "录入成交" })
              : t({ en: "Record another fill", zh: "再录一笔成交" })}
          </Button>
        )}
        <NoteButton
          orderId={order.id}
          title={(order.side === "buy"
            ? t({
                en: "Note on the buy of {symbol}",
                zh: "留言：买入 {symbol}",
              })
            : t({
                en: "Note on the sell of {symbol}",
                zh: "留言：卖出 {symbol}",
              })
          ).replace("{symbol}", order.symbol)}
        />
      </div>
      {fill === null ? null : (
        <FillSheet
          order={fill}
          isOpen={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
          }}
        />
      )}
    </FlowBlock>
  );
}
