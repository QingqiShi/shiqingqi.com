"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { CardDescription } from "@tuja/ui/components/card-description";
import { CardHeader } from "@tuja/ui/components/card-header";
import { CardTitle } from "@tuja/ui/components/card-title";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { CancelledOrderView } from "../views/load-desk.ts";
import { FillSheet } from "./fill-sheet.tsx";
import { SideBadge } from "./side-badge.tsx";

/** An order that the PM cancelled after it went live: what to take off at the broker, and a fill if it filled first. */
export function CancelledOrderCard({ order }: { order: CancelledOrderView }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const shares =
    order.quantity === 1
      ? t({ en: "1 share", zh: "1 股" })
      : t({ en: "{n} shares", zh: "{n} 股" }).replace(
          "{n}",
          order.quantity.toLocaleString("en-GB"),
        );
  const { fill } = order;
  return (
    <Card>
      <div css={stack.item}>
        <CardHeader action={<SideBadge side={order.side} />}>
          <CardTitle level={3}>{`${shares} ${order.symbol}`}</CardTitle>
          <CardDescription>
            {t({ en: "{name} · limit {limit}", zh: "{name} · 限价 {limit}" })
              .replace("{name}", () => order.name)
              .replace("{limit}", order.limitText)}
          </CardDescription>
        </CardHeader>
        {order.reason === null ? null : (
          <Text as="p" look="bodySmall" tone="muted" verbatim>
            {t({
              en: "Why it was cancelled: {reason}",
              zh: "撤单原因：{reason}",
            }).replace("{reason}", () => order.reason ?? "")}
          </Text>
        )}
        {fill === null ? null : (
          <div>
            <Button
              look="outline"
              onClick={() => {
                setSheetOpen(true);
              }}
            >
              {t({ en: "It filled", zh: "已成交" })}
            </Button>
            <FillSheet
              order={fill}
              isOpen={sheetOpen}
              onClose={() => {
                setSheetOpen(false);
              }}
            />
          </div>
        )}
      </div>
    </Card>
  );
}
