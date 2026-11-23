"use client";

import { CoinsIcon } from "@phosphor-icons/react/dist/ssr/Coins";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { CardDescription } from "@tuja/ui/components/card-description";
import { CardHeader } from "@tuja/ui/components/card-header";
import { CardTitle } from "@tuja/ui/components/card-title";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GUARDRAILS } from "../guardrails.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { formatPrice } from "../orders/format-price.ts";
import type { DeskView } from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { useRefusalText } from "./use-refusal-text.ts";

type DividendView = DeskView["dividends"][number];

function parseCents(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

/**
 * The form in which the owner records a dividend as the broker shows it,
 * filled in from the data. With `receivedOn` it changes a recorded dividend,
 * and starts with what was recorded.
 */
export function DividendForm({
  dividend,
  today,
  receivedOn: recordedOn,
  onClose,
}: {
  dividend: Pick<DividendView, "symbol" | "exDate" | "gross" | "tax">;
  today: string;
  receivedOn?: string;
  onClose: () => void;
}) {
  const editing = recordedOn !== undefined;
  const router = useRouter();
  const refusalText = useRefusalText();
  const locale = useLocale();
  const [grossText, setGrossText] = useState(dividend.gross.toFixed(2));
  const [taxText, setTaxText] = useState(dividend.tax.toFixed(2));
  const [receivedOn, setReceivedOn] = useState(recordedOn ?? today);
  const [saving, setSaving] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (which: "save" | "remove", route: string, body: object) => {
    setSaving(which);
    setError(null);
    postJson(route, body)
      .then(() => {
        onClose();
        router.refresh();
      })
      .catch((cause: unknown) => {
        setError(refusalText(cause));
        setSaving(null);
      });
  };

  const gross = parseCents(grossText);
  const tax = parseCents(taxText);
  const grossValid = gross !== null && gross > 0;
  const taxValid = tax !== null && tax >= 0 && (gross === null || tax <= gross);
  const dateValid =
    receivedOn !== "" && receivedOn >= dividend.exDate && receivedOn <= today;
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
        send("save", editing ? "/api/dividends/edit" : "/api/dividends", {
          symbol: dividend.symbol,
          exDate: dividend.exDate,
          gross,
          tax,
          receivedOn,
        });
      }}
    >
      <TextField
        label={t({ en: "Dividend before tax", zh: "税前股息" })}
        description={t({
          en: "In USD, as the broker shows it.",
          zh: "以美元计，与券商显示的一致。",
        })}
        inputMode="decimal"
        value={grossText}
        leading="$"
        error={
          grossValid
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
        label={t({ en: "US withholding tax", zh: "美国预扣税" })}
        description={(editing
          ? t({
              en: "As recorded. The usual rate is {rate} of the amount before tax.",
              zh: "这是录入时的金额。通常为税前金额的 {rate}。",
            })
          : t({
              en: "Filled in at {rate} of the amount before tax. If the broker withheld another amount, enter that.",
              zh: "已按税前金额的 {rate} 算好。如果券商实际预扣的金额不同，请改成实际金额。",
            })
        ).replace(
          "{rate}",
          `${String(Math.round(GUARDRAILS.dividendWithholdingTax * 100))}%`,
        )}
        inputMode="decimal"
        value={taxText}
        leading="$"
        error={
          taxValid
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
        label={t({ en: "Day received", zh: "到账日期" })}
        description={t({
          en: "From the ex-date, {from}, to today.",
          zh: "从除息日 {from} 到今天。",
        }).replace("{from}", displayDate(dividend.exDate, locale, "weekday"))}
        min={dividend.exDate}
        max={today}
        value={receivedOn}
        onValueChange={setReceivedOn}
        error={
          dateValid
            ? undefined
            : t({
                en: "Pick a day from the ex-date to today.",
                zh: "请选择除息日到今天之间的一天。",
              })
        }
      />
      <Text as="p" look="body" weight="semibold" numeric>
        {t({ en: "Into cash: {net}", zh: "计入现金：{net}" }).replace(
          "{net}",
          net === null ? "—" : formatMoney(net),
        )}
      </Text>
      {error === null ? null : <Callout intent="destructive">{error}</Callout>}
      <FormFooter>
        <Button look="ghost" type="button" onClick={onClose}>
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        {editing ? (
          <Button
            look="outline"
            type="button"
            loading={saving === "remove"}
            disabled={saving !== null}
            onClick={() => {
              send("remove", "/api/dividends/remove", {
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
          disabled={!grossValid || !taxValid || !dateValid || saving !== null}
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
 * A dividend the data says the fund is owed: the prepared numbers, and the
 * sheet in which the owner records what the broker paid.
 */
export function DividendCard({
  dividend,
  today,
}: {
  dividend: DividendView;
  today: string;
}) {
  const locale = useLocale();
  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <Card>
      <div css={stack.item}>
        <CardHeader>
          <CardTitle level={3}>
            {t({ en: "{symbol} dividend", zh: "{symbol} 股息" }).replace(
              "{symbol}",
              dividend.symbol,
            )}
          </CardTitle>
          <CardDescription>
            {t({
              en: "{name} · ex-date {date} · {shares} × {perShare} a share",
              zh: "{name} · 除息日 {date} · {shares} 股 × {perShare}",
            })
              .replace("{name}", dividend.name)
              .replace(
                "{date}",
                displayDate(dividend.exDate, locale, "weekday"),
              )
              .replace("{shares}", dividend.shares.toLocaleString("en-GB"))
              .replace("{perShare}", formatPrice(dividend.perShare))}
          </CardDescription>
        </CardHeader>
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {t({
            en: "The market data says the fund is owed this dividend: {gross} before tax, {tax} of US withholding tax, {net} into cash. A dividend is usually paid some weeks after its ex-date. Record it when your broker shows the payment: it enters the book only then.",
            zh: "根据市场数据，基金应收到这笔股息：税前 {gross}，美国预扣税 {tax}，计入现金 {net}。股息通常在除息日之后几周才到账。券商显示到账后再录入，录入后才记入账本。",
          })
            .replace("{gross}", formatMoney(dividend.gross))
            .replace("{tax}", formatMoney(dividend.tax))
            .replace("{net}", formatMoney(dividend.net))}
        </Text>
        <div>
          <Button
            look="primary"
            icon={<CoinsIcon weight="bold" />}
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            {t({ en: "Record it", zh: "录入" })}
          </Button>
        </div>
      </div>
      <Sheet
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({
          en: "{symbol} dividend",
          zh: "{symbol} 股息",
        }).replace("{symbol}", dividend.symbol)}
      >
        <DividendForm
          dividend={dividend}
          today={today}
          onClose={() => {
            setSheetOpen(false);
          }}
        />
      </Sheet>
    </Card>
  );
}
