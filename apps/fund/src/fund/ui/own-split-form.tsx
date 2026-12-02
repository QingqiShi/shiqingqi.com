"use client";

import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/ssr/ArrowsSplit";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Select } from "@tuja/ui/components/select";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OwnSplitEdit } from "../views/load-book-edits.ts";
import { displayDate } from "./display-date.ts";
import { useRefusalText } from "./use-refusal-text.ts";

/** A split of the data that waits, as the form compares the owner's entry with it. */
export interface DataSplit {
  symbol: string;
  date: string;
  numerator: number;
  denominator: number;
}

function parseCents(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

function parseWhole(text: string): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(value) && value > 0
    ? value
    : null;
}

/** What the market data says of the split the owner enters, when it differs from the entry. */
function DataNote({
  symbol,
  date,
  ratio,
  waiting,
}: {
  symbol: string;
  date: string;
  ratio: { numerator: number; denominator: number } | null;
  waiting: readonly DataSplit[];
}) {
  const locale = useLocale();
  if (symbol === "" || date === "" || ratio === null) return null;
  const data = waiting.find(
    (split) => split.symbol === symbol && split.date === date,
  );
  const others = waiting
    .filter((split) => split.symbol === symbol && split.date !== date)
    .map((split) => displayDate(split.date, locale, "weekday"))
    .join(", ");
  let note: string;
  if (data === undefined) {
    note =
      others === ""
        ? t({
            en: "The market data shows no split of {symbol} on this date.",
            zh: "市场数据里没有 {symbol} 在这一天的拆股。",
          }).replace("{symbol}", symbol)
        : t({
            en: "The market data shows no split of {symbol} on this date. It shows one on {dates}, which waits on the Desk.",
            zh: "市场数据里没有 {symbol} 在这一天的拆股。它显示的是 {dates} 的拆股，在交易台上等待确认。",
          })
            .replace("{symbol}", symbol)
            .replace("{dates}", others);
  } else if (
    data.numerator * ratio.denominator !==
    ratio.numerator * data.denominator
  ) {
    note = t({
      en: "The market data shows {numerator} new shares for {denominator} old on this date.",
      zh: "市场数据显示这一天是每 {denominator} 股旧股换 {numerator} 股新股。",
    })
      .replace("{numerator}", String(data.numerator))
      .replace("{denominator}", String(data.denominator));
  } else {
    return null;
  }
  return (
    <Callout intent="info">
      <div css={stack.text}>
        <Text as="p" look="bodySmall" measure="none">
          {note}
        </Text>
        <Text as="p" look="bodySmall" measure="none">
          {t({
            en: "It is recorded as you enter it, and its line in the journal says so.",
            zh: "仍按你填写的录入，日志里这一行会注明。",
          })}
        </Text>
      </div>
    </Callout>
  );
}

export type OwnSplitFormProps = {
  onClose: () => void;
} & (
  | {
      /** The stocks the fund holds, to pick the one that split. */
      held: readonly { symbol: string; name: string }[];
      /** The splits of the data that wait. */
      waiting: readonly DataSplit[];
      /** Today, the last date a split can have. */
      today: string;
    }
  | {
      /** A split the owner entered, which the owner changes. */
      edit: OwnSplitEdit;
    }
);

/**
 * The form in which the owner enters a split as the broker shows it, with
 * its ratio, whether or not the market data shows it, and the cash for a
 * part of a share. With `edit` it changes such a split or takes it out.
 */
export function OwnSplitForm(props: OwnSplitFormProps) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const edit = "edit" in props ? props.edit : null;
  const today = edit?.today ?? ("today" in props ? props.today : "");
  const [symbol, setSymbol] = useState(
    edit?.symbol ?? ("held" in props ? (props.held.at(0)?.symbol ?? "") : ""),
  );
  const [date, setDate] = useState(edit?.date ?? "");
  const [numeratorText, setNumeratorText] = useState(
    edit === null ? "" : String(edit.numerator),
  );
  const [denominatorText, setDenominatorText] = useState(
    edit === null ? "" : String(edit.denominator),
  );
  const [cashText, setCashText] = useState((edit?.cashUsd ?? 0).toFixed(2));
  const [saving, setSaving] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (which: "save" | "remove", route: string, body: object) => {
    setSaving(which);
    setError(null);
    postJson(route, body)
      .then(() => {
        props.onClose();
        router.refresh();
      })
      .catch((cause: unknown) => {
        setError(refusalText(cause));
        setSaving(null);
      });
  };

  const numerator = parseWhole(numeratorText);
  const denominator = parseWhole(denominatorText);
  const ratioValid =
    numerator !== null && denominator !== null && numerator !== denominator;
  const cash = parseCents(cashText);
  const cashValid = cash !== null && cash >= 0;
  const dateValid = date !== "" && date <= today;
  const canSave =
    symbol !== "" && dateValid && ratioValid && cashValid && saving === null;

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        send("save", edit === null ? "/api/splits" : "/api/splits/edit", {
          symbol,
          date,
          cashUsd: cash,
          ratio: { numerator, denominator },
        });
      }}
    >
      {"held" in props ? (
        <>
          <Select
            label={t({ en: "Stock", zh: "股票" })}
            options={props.held.map((stock) => ({
              value: stock.symbol,
              label: `${stock.symbol} · ${stock.name}`,
            }))}
            value={symbol}
            onChange={(event) => {
              setSymbol(event.target.value);
            }}
          />
          <DateField
            label={t({ en: "Date of the split", zh: "拆股日期" })}
            description={t({
              en: "The first day the stock traded in the new shares, as your broker records it. The fund must have held the stock at the open of that day.",
              zh: "按新股数交易的第一天，以券商的记录为准。基金在那天开盘时必须持有这只股票。",
            })}
            max={today}
            value={date}
            onValueChange={setDate}
            error={
              date === "" || dateValid
                ? undefined
                : t({
                    en: "Pick a day up to today.",
                    zh: "请选择今天或更早的一天。",
                  })
            }
          />
        </>
      ) : (
        <Text as="p" look="body" numeric>
          {`${symbol} · ${date}`}
        </Text>
      )}
      <TextField
        label={t({ en: "New shares", zh: "新股数" })}
        description={t({
          en: "For a 4-for-1 split, 4; for a 1-for-10 reverse split, 1.",
          zh: "4 拆 1 填 4；10 合 1 填 1。",
        })}
        inputMode="numeric"
        value={numeratorText}
        onChange={(event) => {
          setNumeratorText(event.target.value);
        }}
      />
      <TextField
        label={t({ en: "For old shares", zh: "对应旧股数" })}
        description={t({
          en: "For a 4-for-1 split, 1; for a 1-for-10 reverse split, 10.",
          zh: "4 拆 1 填 1；10 合 1 填 10。",
        })}
        inputMode="numeric"
        value={denominatorText}
        error={
          numeratorText === "" || denominatorText === "" || ratioValid
            ? undefined
            : t({
                en: "Enter two different whole numbers above zero.",
                zh: "请填写两个不同的正整数。",
              })
        }
        onChange={(event) => {
          setDenominatorText(event.target.value);
        }}
      />
      <TextField
        label={t({ en: "Cash for the part of a share", zh: "零股折现金额" })}
        description={t({
          en: "What the broker paid for a part of a share left over, in USD, or zero.",
          zh: "券商为剩下的零股支付的美元金额，没有就填 0。",
        })}
        inputMode="decimal"
        value={cashText}
        leading="$"
        error={
          cashValid
            ? undefined
            : t({
                en: "Enter the amount in USD, zero or more.",
                zh: "请输入不小于 0 的美元金额。",
              })
        }
        onChange={(event) => {
          setCashText(event.target.value);
        }}
      />
      {"waiting" in props ? (
        <DataNote
          symbol={symbol}
          date={date}
          ratio={ratioValid ? { numerator, denominator } : null}
          waiting={props.waiting}
        />
      ) : null}
      {error === null ? null : <Callout intent="destructive">{error}</Callout>}
      <FormFooter>
        <Button look="ghost" type="button" onClick={props.onClose}>
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        {edit === null ? null : (
          <Button
            look="outline"
            type="button"
            loading={saving === "remove"}
            disabled={saving !== null}
            onClick={() => {
              send("remove", "/api/splits/remove", { symbol, date });
            }}
          >
            {t({ en: "Take it out of the book", zh: "从账本中删除" })}
          </Button>
        )}
        <Button
          look="primary"
          type="submit"
          loading={saving === "save"}
          disabled={!canSave}
        >
          {edit === null
            ? t({ en: "Record the split", zh: "录入拆股" })
            : t({ en: "Save", zh: "保存" })}
        </Button>
      </FormFooter>
    </form>
  );
}

/**
 * Opens the form for a split that the owner enters as the broker shows it,
 * which the market data may not show, so no card on the Desk asks for it.
 */
export function RecordSplitButton({
  held,
  waiting,
  today,
}: {
  held: readonly { symbol: string; name: string }[];
  waiting: readonly DataSplit[];
  today: string;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const close = () => {
    setSheetOpen(false);
  };
  return (
    <>
      <Button
        look="ghost"
        size="sm"
        icon={<ArrowsSplitIcon weight="bold" />}
        onClick={() => {
          setSheetOpen(true);
        }}
      >
        {t({ en: "Record a split", zh: "录入拆股" })}
      </Button>
      <Sheet
        isOpen={sheetOpen}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({ en: "Record a split", zh: "录入拆股" })}
      >
        <OwnSplitForm
          held={held}
          waiting={waiting}
          today={today}
          onClose={close}
        />
      </Sheet>
    </>
  );
}
