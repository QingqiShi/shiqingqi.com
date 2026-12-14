"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Select } from "@tuja/ui/components/select";
import { Text } from "@tuja/ui/components/text";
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
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { useDisplayDate } from "./today.tsx";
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
  today,
  onSaved,
}: {
  symbols: readonly CorrectableSymbol[];
  today: string;
  onSaved: () => void;
}) {
  const symbolLabel = useSymbolLabel();
  const [symbol, setSymbol] = useState(symbols.at(0)?.symbol ?? "");
  const [date, setDate] = useState("");
  const [closeText, setCloseText] = useState("");
  const [note, setNote] = useState("");
  const { save, saving, error } = useUserSave<"save">(onSaved);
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
  const displayDate = useDisplayDate();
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
      detail={displayDate(item.date)}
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

/** Opens the form where the user corrects a stored close, in a sheet. */
export function CorrectCloseButton({
  symbols,
  today,
}: {
  symbols: readonly CorrectableSymbol[];
  today: string;
}) {
  const form = useFormSheet();
  const title = t({ en: "Correct a close", zh: "修正收盘价" });
  return (
    <>
      <Button
        look="ghost"
        size="sm"
        icon={<PencilSimpleIcon weight="bold" />}
        onClick={form.open}
      >
        {title}
      </Button>
      <FormSheet form={form} title={title}>
        <div css={stack.group}>
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "The fund is valued at the data source's closes. When one is wrong, enter the right one. Every page and the team's figures then use your value until you delete it. Delete it once the source has the right close.",
              zh: "基金按数据源的收盘价估值。某个收盘价有误时，填上正确的：在你删除之前，所有页面和团队看到的数字都按它算；等数据源改正了，再删除。",
            })}
          </Text>
          <CorrectionForm
            symbols={symbols}
            today={today}
            onSaved={form.close}
          />
        </div>
      </FormSheet>
    </>
  );
}

/** The corrections in force. The user deletes one once the source has the right close. */
export function CloseCorrections({
  items,
}: {
  items: readonly CloseCorrectionItem[];
}) {
  return (
    <List>
      {items.map((item) => (
        <CorrectionRow key={item.id} item={item} />
      ))}
    </List>
  );
}
