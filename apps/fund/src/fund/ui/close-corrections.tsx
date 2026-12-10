"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Select } from "@tuja/ui/components/select";
import { TextField } from "@tuja/ui/components/text-field";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type {
  CloseCorrectionItem,
  CorrectableSymbol,
} from "../views/load-close-corrections.ts";
import { Denied } from "./denied.tsx";
import { displayDate } from "./display-date.ts";
import { useUserSave } from "./use-user-save.ts";

function useSymbolLabel() {
  const benchmark = t({ en: "S&P 500", zh: "标普 500" });
  return (symbol: string, name?: string) =>
    symbol === BENCHMARK_SYMBOL
      ? benchmark
      : name === undefined
        ? symbol
        : `${symbol} · ${name}`;
}

function parsePrice(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  return text.trim() !== "" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function CorrectionForm({
  symbols,
  initialSymbol,
  today,
  onSaved,
}: {
  symbols: readonly CorrectableSymbol[];
  initialSymbol: string;
  today: string;
  onSaved: (symbol: string) => void;
}) {
  const symbolLabel = useSymbolLabel();
  const [symbol, setSymbol] = useState(initialSymbol);
  const [date, setDate] = useState("");
  const [closeText, setCloseText] = useState("");
  const [note, setNote] = useState("");
  const { save, saving, error } = useUserSave<"save">(() => {
    onSaved(symbol);
  });
  const since = symbols.find((option) => option.symbol === symbol)?.since;
  const close = parsePrice(closeText);
  const canSave =
    symbol !== "" &&
    date !== "" &&
    close !== null &&
    note.trim() !== "" &&
    saving === null;
  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        save("save", "/api/close-corrections", { symbol, date, close, note });
      }}
    >
      <Select
        disabled={saving !== null}
        label={t({ en: "Stock or index", zh: "股票或指数" })}
        options={symbols.map((option) => ({
          value: option.symbol,
          label: symbolLabel(option.symbol, option.name),
        }))}
        value={symbol}
        onChange={(event) => {
          setSymbol(event.target.value);
        }}
      />
      <DateField
        readOnly={saving !== null}
        label={t({ en: "Trading day", zh: "交易日" })}
        description={t({
          en: "A day whose close the fund has stored.",
          zh: "基金存有收盘价的一天。",
        })}
        min={since}
        max={today}
        value={date}
        onValueChange={setDate}
      />
      <TextField
        readOnly={saving !== null}
        label={t({ en: "Correct close", zh: "正确的收盘价" })}
        inputMode="decimal"
        leading="$"
        value={closeText}
        error={
          closeText === "" || close !== null
            ? undefined
            : t({
                en: "Enter a price above zero.",
                zh: "请输入大于 0 的价格。",
              })
        }
        onChange={(event) => {
          setCloseText(event.target.value);
        }}
      />
      <Textarea
        readOnly={saving !== null}
        label={t({ en: "Note", zh: "备注" })}
        description={t({
          en: "Where the right close comes from. The team reads it in the trade log.",
          zh: "正确收盘价的来源。团队会在交易记录里看到。",
        })}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <Denied error={error} />
      <FormFooter>
        <Button
          look="primary"
          type="submit"
          loading={saving === "save"}
          disabled={!canSave}
        >
          {t({ en: "Correct the close", zh: "修正收盘价" })}
        </Button>
      </FormFooter>
    </form>
  );
}

function CorrectionRow({ item }: { item: CloseCorrectionItem }) {
  const locale = useLocale();
  const symbolLabel = useSymbolLabel();
  const { save, saving, error } = useUserSave<"remove">(() => undefined);
  return (
    <ListRow
      wrap
      value={formatPrice(item.close)}
      valueDetail={
        item.raw === null
          ? undefined
          : t({ en: "Source {raw}", zh: "数据源 {raw}" }).replace(
              "{raw}",
              formatUsd(item.raw),
            )
      }
      detail={displayDate(item.date, locale, "dayYear")}
      extra={item.note}
      below={
        <>
          <Button
            size="sm"
            look="outline"
            icon={<TrashIcon weight="bold" />}
            loading={saving === "remove"}
            onClick={() => {
              save("remove", "/api/close-corrections/remove", { id: item.id });
            }}
          >
            {t({ en: "Delete", zh: "删除" })}
          </Button>
          <Denied error={error} />
        </>
      }
    >
      {symbolLabel(item.symbol)}
    </ListRow>
  );
}

/**
 * The user's corrections of stored closes: a form to add one, and the
 * corrections in force. The user deletes a correction once the source has the
 * right close.
 */
export function CloseCorrections({
  symbols,
  items,
  today,
}: {
  symbols: readonly CorrectableSymbol[];
  items: readonly CloseCorrectionItem[];
  today: string;
}) {
  const [saved, setSaved] = useState({
    count: 0,
    symbol: symbols.at(0)?.symbol ?? "",
  });
  return (
    <div css={stack.group}>
      <Card>
        {/* `useUserSave` keeps `saving` after a save, for forms that leave; this one stays, so a new one takes the next correction. */}
        <CorrectionForm
          key={saved.count}
          symbols={symbols}
          initialSymbol={saved.symbol}
          today={today}
          onSaved={(symbol) => {
            setSaved((last) => ({ count: last.count + 1, symbol }));
          }}
        />
      </Card>
      {items.length === 0 ? null : (
        <List>
          {items.map((item) => (
            <CorrectionRow key={item.id} item={item} />
          ))}
        </List>
      )}
    </div>
  );
}
