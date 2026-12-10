"use client";

import { CoinsIcon } from "@phosphor-icons/react/dist/ssr/Coins";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Select } from "@tuja/ui/components/select";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { roundCents } from "../ledger/round-cents.ts";
import { formatPrice, formatShares } from "../orders/format-price.ts";
import { TRADING_TERMS } from "../trading-terms.ts";
import type { DeskView } from "../views/load-desk.ts";
import { Denied } from "./denied.tsx";
import { displayDate } from "./display-date.ts";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { formatMoney } from "./format-money.ts";
import { useUserSave } from "./use-user-save.ts";

type DividendView = DeskView["dividends"][number];

function parseCents(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

/** A dividend from the market data that still waits to be recorded. The form compares the user's entry with it. */
export type DataDividend = Pick<
  DividendView,
  "symbol" | "exDate" | "shares" | "gross"
>;

/**
 * What the market data says about the dividend the user enters, when it
 * differs from the entry. Renders nothing when it agrees, or when there is
 * nothing to compare yet.
 */
function DataNote({
  symbol,
  exDate,
  gross,
  waiting,
}: {
  symbol: string;
  exDate: string;
  gross: number | null;
  waiting: readonly DataDividend[];
}) {
  const locale = useLocale();
  if (symbol === "" || exDate === "") return null;
  const data = waiting.find(
    (row) => row.symbol === symbol && row.exDate === exDate,
  );
  const others = waiting
    .filter((row) => row.symbol === symbol && row.exDate !== exDate)
    .map((row) => displayDate(row.exDate, locale, "weekday"))
    .join(", ");
  let note: string;
  if (data === undefined) {
    note =
      others === ""
        ? t({
            en: "The market data shows no dividend of {symbol} with this ex-date.",
            zh: "市场数据里没有 {symbol} 在这个除息日的股息。",
          }).replace("{symbol}", symbol)
        : t({
            en: "The market data shows no dividend of {symbol} with this ex-date. It shows one with the ex-date {dates}, waiting to be recorded on the Desk.",
            zh: "市场数据里没有 {symbol} 在这个除息日的股息。它显示的是除息日为 {dates} 的股息，在交易台上等待录入。",
          })
            .replace("{symbol}", symbol)
            .replace("{dates}", others);
  } else if (gross !== null && gross !== data.gross) {
    note = t({
      en: "The market data gives {gross} before tax on {shares} shares.",
      zh: "市场数据给出的是 {shares} 股税前合计 {gross}。",
    })
      .replace("{gross}", formatMoney(data.gross))
      .replace("{shares}", formatShares(data.shares));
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

/**
 * The form where the user records a dividend as the broker shows it,
 * prefilled from the market data. With `receivedOn`, it changes a recorded
 * dividend and starts with the recorded values. With `choose`, the user
 * enters a dividend that the market data may not show, so the form also asks
 * for the stock and the ex-date.
 */
export function DividendForm({
  dividend,
  today,
  receivedOn: recordedOn,
  choose,
  onClose,
}: {
  dividend: Pick<DividendView, "symbol" | "exDate" | "gross" | "tax"> & {
    /** The shares of the market data's dividend. The form names them when the amount entered differs from the data's. */
    shares?: number;
  };
  today: string;
  receivedOn?: string;
  /** The stocks the fund has held, and the dividends from the market data that wait to be recorded. */
  choose?: {
    stocks: readonly { symbol: string; name: string }[];
    waiting: readonly DataDividend[];
  };
  onClose: () => void;
}) {
  const editing = recordedOn !== undefined;
  const locale = useLocale();
  const [symbol, setSymbol] = useState(dividend.symbol);
  const [exDate, setExDate] = useState(dividend.exDate);
  const [grossText, setGrossText] = useState(
    choose === undefined ? dividend.gross.toFixed(2) : "",
  );
  const [taxText, setTaxText] = useState(
    choose === undefined ? dividend.tax.toFixed(2) : "",
  );
  const [receivedOn, setReceivedOn] = useState(recordedOn ?? today);
  const { save, saving, error } = useUserSave<"save" | "remove">(onClose);

  const gross = parseCents(grossText);
  const tax = parseCents(taxText);
  const grossValid = gross !== null && gross > 0;
  const taxValid = tax !== null && tax >= 0 && (gross === null || tax <= gross);
  const exDateValid = exDate !== "" && exDate <= today;
  const dateValid =
    exDateValid &&
    receivedOn !== "" &&
    receivedOn >= exDate &&
    receivedOn <= today;
  const net =
    gross !== null && tax !== null && grossValid && taxValid
      ? roundCents(gross - tax)
      : null;

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!grossValid || !taxValid || !dateValid) return;
        save("save", editing ? "/api/dividends/edit" : "/api/dividends", {
          symbol,
          exDate,
          gross,
          tax,
          receivedOn,
        });
      }}
    >
      {choose === undefined ? null : (
        <>
          <Select
            disabled={saving !== null}
            label={t({ en: "Stock", zh: "股票" })}
            options={choose.stocks.map((stock) => ({
              value: stock.symbol,
              label: `${stock.symbol} · ${stock.name}`,
            }))}
            value={symbol}
            onChange={(event) => {
              setSymbol(event.target.value);
            }}
          />
          <DateField
            readOnly={saving !== null}
            label={t({ en: "Ex-date", zh: "除息日" })}
            description={t({
              en: "As your broker shows it. The fund must have held the stock at the open of that day.",
              zh: "以券商显示的为准。基金在那天开盘时必须持有这只股票。",
            })}
            max={today}
            value={exDate}
            onValueChange={setExDate}
            error={
              exDate === "" || exDateValid
                ? undefined
                : t({
                    en: "Pick a day up to today.",
                    zh: "请选择今天或更早的一天。",
                  })
            }
          />
        </>
      )}
      <TextField
        readOnly={saving !== null}
        label={t({ en: "Dividend before tax", zh: "税前股息" })}
        description={t({
          en: "In USD, as the broker shows it.",
          zh: "以美元计，与券商显示的一致。",
        })}
        inputMode="decimal"
        value={grossText}
        leading="$"
        error={
          grossValid || (choose !== undefined && grossText.trim() === "")
            ? undefined
            : t({
                en: "Enter the amount in USD, above zero.",
                zh: "请输入大于 0 的美元金额。",
              })
        }
        onChange={(event) => {
          setGrossText(event.target.value);
        }}
      />
      <TextField
        readOnly={saving !== null}
        label={t({ en: "US withholding tax", zh: "美国预扣税" })}
        description={(editing
          ? t({
              en: "As recorded. The usual rate is {rate} of the amount before tax.",
              zh: "这是录入时的金额。通常为税前金额的 {rate}。",
            })
          : choose !== undefined
            ? t({
                en: "As the broker shows it. The usual rate is {rate} of the amount before tax.",
                zh: "以券商显示的为准。通常为税前金额的 {rate}。",
              })
            : t({
                en: "Filled in at {rate} of the amount before tax. If the broker withheld another amount, enter that.",
                zh: "已按税前金额的 {rate} 算好。如果券商实际预扣的金额不同，请改成实际金额。",
              })
        ).replace(
          "{rate}",
          `${String(Math.round(TRADING_TERMS.dividendWithholdingTax * 100))}%`,
        )}
        inputMode="decimal"
        value={taxText}
        leading="$"
        error={
          taxValid || (choose !== undefined && taxText.trim() === "")
            ? undefined
            : t({
                en: "Enter the tax in USD, from zero up to the amount before tax.",
                zh: "请输入预扣税（美元），不超过税前金额。",
              })
        }
        onChange={(event) => {
          setTaxText(event.target.value);
        }}
      />
      <DateField
        readOnly={saving !== null}
        label={t({ en: "Day received", zh: "到账日期" })}
        description={t({
          en: "From the ex-date, {from}, to today.",
          zh: "从除息日 {from} 到今天。",
        }).replace(
          "{from}",
          exDate === "" ? "—" : displayDate(exDate, locale, "weekday"),
        )}
        min={exDate === "" ? undefined : exDate}
        max={today}
        value={receivedOn}
        onValueChange={setReceivedOn}
        error={
          dateValid || (choose !== undefined && !exDateValid)
            ? undefined
            : t({
                en: "Pick a day from the ex-date to today.",
                zh: "请选择除息日到今天之间的一天。",
              })
        }
      />
      {editing ? null : (
        <DataNote
          symbol={symbol}
          exDate={exDate}
          gross={grossValid ? gross : null}
          waiting={
            choose?.waiting ?? [{ ...dividend, shares: dividend.shares ?? 0 }]
          }
        />
      )}
      <Text as="p" look="body" weight="semibold" numeric>
        {t({ en: "Into cash: {net}", zh: "计入现金：{net}" }).replace(
          "{net}",
          net === null ? "—" : formatMoney(net),
        )}
      </Text>
      <Denied error={error} />
      <FormFooter>
        <Button
          look="ghost"
          type="button"
          disabled={saving !== null}
          onClick={onClose}
        >
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        {editing ? (
          <Button
            look="outline"
            type="button"
            loading={saving === "remove"}
            disabled={saving !== null}
            onClick={() => {
              save("remove", "/api/dividends/remove", {
                symbol: dividend.symbol,
                exDate: dividend.exDate,
              });
            }}
          >
            {t({ en: "Change to not received", zh: "改为未到账" })}
          </Button>
        ) : null}
        <Button
          look="primary"
          type="submit"
          loading={saving === "save"}
          disabled={
            !grossValid ||
            !taxValid ||
            !dateValid ||
            symbol === "" ||
            saving !== null
          }
        >
          {editing
            ? t({ en: "Save", zh: "保存" })
            : t({ en: "Record the dividend", zh: "录入股息" })}
        </Button>
      </FormFooter>
    </form>
  );
}

/**
 * Opens the form for a dividend that the market data may not show, so no row
 * of the Desk asks for it. The user enters it as the broker shows it.
 */
export function RecordDividendButton({
  stocks,
  waiting,
  today,
}: {
  stocks: readonly { symbol: string; name: string }[];
  waiting: readonly DataDividend[];
  today: string;
}) {
  const form = useFormSheet();
  return (
    <>
      <Button
        look="ghost"
        size="sm"
        icon={<CoinsIcon weight="bold" />}
        onClick={form.open}
      >
        {t({ en: "Record a dividend", zh: "录入股息" })}
      </Button>
      <FormSheet
        form={form}
        title={t({ en: "Record a dividend", zh: "录入股息" })}
      >
        <DividendForm
          dividend={{
            symbol: stocks.at(0)?.symbol ?? "",
            exDate: "",
            gross: 0,
            tax: 0,
          }}
          today={today}
          choose={{ stocks, waiting }}
          onClose={form.close}
        />
      </FormSheet>
    </>
  );
}

/** The title of a dividend form. */
export function useDividendTitle() {
  const title = t({ en: "{symbol} dividend", zh: "{symbol} 股息" });
  return (dividend: { symbol: string }) =>
    title.replace("{symbol}", dividend.symbol);
}

/** A dividend that the market data says the fund is owed: the data's numbers, and the form where the user records what the broker paid. */
export function WaitingDividend({
  dividend,
  today,
  onClose,
}: {
  dividend: DividendView;
  today: string;
  onClose: () => void;
}) {
  const locale = useLocale();
  return (
    <div css={stack.group}>
      <div css={stack.text}>
        <Text as="p" look="body" measure="none" numeric>
          {t({
            en: "{name} · ex-date {date} · {shares} × {perShare} a share",
            zh: "{name} · 除息日 {date} · {shares} 股 × {perShare}",
          })
            .replace("{name}", () => dividend.name)
            .replace("{date}", displayDate(dividend.exDate, locale, "weekday"))
            .replace("{shares}", formatShares(dividend.shares))
            .replace("{perShare}", formatPrice(dividend.perShare))}
        </Text>
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {t({
            en: "Record it when your broker shows the payment, usually some weeks after the ex-date. It enters the book only then.",
            zh: "券商显示到账后再录入，通常在除息日之后几周；录入后才记入账本。",
          })}
        </Text>
      </div>
      <DividendForm dividend={dividend} today={today} onClose={onClose} />
    </div>
  );
}
