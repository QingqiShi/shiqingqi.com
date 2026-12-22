"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { useState, type ReactNode } from "react";
import { formatPrice } from "../orders/format-price.ts";
import type { TradeLogItem, TradeLogSubject } from "../views/load-trade-log.ts";
import { displayDate } from "./display-date.ts";
import { useFormSheet } from "./form-sheet.tsx";
import { formatMoney } from "./format-money.ts";
import { TradeLogKindText } from "./trade-log-kind-text.tsx";
import { TradeLogSheet } from "./trade-log-sheet.tsx";
import { useTradeLogName } from "./use-trade-log-name.ts";

/** The kinds that the name of the row already says. */
const NAMED_KINDS = new Set<TradeLogItem["kind"]>([
  "dividend",
  "split",
  "correction",
]);

/** The main figure of a line, and what it is. */
function useFigure(): (
  subject: TradeLogSubject | null,
) => { value: ReactNode; valueDetail: ReactNode } | null {
  const limit = t({ en: "limit", zh: "限价" });
  const each = t({ en: "a share", zh: "每股" });
  const net = t({ en: "after tax", zh: "税后" });
  return (subject) => {
    switch (subject?.kind) {
      case "order":
        return { value: formatPrice(subject.price), valueDetail: limit };
      case "fill":
        return { value: formatPrice(subject.price), valueDetail: each };
      case "dividend":
        return { value: formatMoney(subject.net), valueDetail: net };
      default:
        return null;
    }
  };
}

/**
 * One line for each decision about an order, each event that happened to an
 * order or a holding, and each note that the user left on an order. A press
 * opens it in full, with the way to change it. The lines of one stock on its
 * own page (`isOneStock`) do not repeat its symbol.
 */
export function TradeLogList({
  entries,
  isOneStock = false,
}: {
  entries: readonly TradeLogItem[];
  isOneStock?: boolean;
}) {
  const locale = useLocale();
  const nameOf = useTradeLogName(isOneStock);
  const fullNameOf = useTradeLogName(false);
  const figureOf = useFigure();
  const form = useFormSheet();
  const [isEditing, setIsEditing] = useState(false);
  // Kept while the sheet closes, so that its content does not vanish first.
  const [reading, setReading] = useState<TradeLogItem | null>(null);
  return (
    <>
      <List form="plain">
        {entries.map((entry) => (
          <ListRow
            key={entry.id}
            {...figureOf(entry.subject)}
            detail={
              <>
                {NAMED_KINDS.has(entry.kind) ? null : (
                  <>
                    <TradeLogKindText kind={entry.kind} />
                    {" · "}
                  </>
                )}
                {displayDate(entry.date, locale, "dayYear")}
              </>
            }
            onClick={() => {
              setReading(entry);
              setIsEditing(false);
              form.open();
            }}
          >
            {nameOf(entry)}
          </ListRow>
        ))}
      </List>
      <TradeLogSheet
        form={form}
        entry={reading}
        name={
          reading === null ? (
            ""
          ) : reading.kind === "note" ? (
            <TradeLogKindText kind="note" />
          ) : (
            fullNameOf(reading)
          )
        }
        isEditing={isEditing}
        onEditing={setIsEditing}
        hasStockLink={!isOneStock}
      />
    </>
  );
}
