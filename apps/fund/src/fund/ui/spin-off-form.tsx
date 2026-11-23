"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { postJson } from "@tuja/auth-ui/fetch-json";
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
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ResolvedTicker } from "../desk/resolve-ticker.ts";
import type { SpinOffEdit } from "../views/load-book-edits.ts";
import { displayDate } from "./display-date.ts";
import { useRefusalText } from "./use-refusal-text.ts";

function parseCents(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

function parseShares(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  return text.trim() !== "" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export type SpinOffFormProps = {
  onClose: () => void;
} & (
  | {
      /** A split of the data that the owner says was a spin-off: the parent and the date are known. */
      parent: { symbol: string; date: string };
    }
  | {
      /** The stocks the fund holds, for the owner to pick the parent from. */
      held: readonly { symbol: string; name: string }[];
      /** Today, the last date a spin-off can have. */
      today: string;
    }
  | {
      /** A recorded spin-off that the owner changes. */
      edit: SpinOffEdit;
    }
);

/**
 * The form in which the owner records a spin-off as the broker shows it:
 * the new company's ticker, the whole shares received and the cash for a
 * part of a share. The ticker must resolve to a company name before the
 * form can save, so that the shares go to the right company.
 */
export function SpinOffForm(props: SpinOffFormProps) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const locale = useLocale();
  const fixed = "parent" in props ? props.parent : null;
  const edit = "edit" in props ? props.edit : null;
  const today = "today" in props ? props.today : (edit?.today ?? null);
  const parents = "held" in props ? props.held : (edit?.parents ?? null);
  const [parentSymbol, setParentSymbol] = useState(
    fixed?.symbol ??
      edit?.parentSymbol ??
      ("held" in props ? (props.held.at(0)?.symbol ?? "") : ""),
  );
  const [date, setDate] = useState(fixed?.date ?? edit?.date ?? "");
  const [tickerText, setTickerText] = useState(edit?.newSymbol ?? "");
  const [resolved, setResolved] = useState<ResolvedTicker | null>(
    edit === null
      ? null
      : {
          symbol: edit.newSymbol,
          name: edit.name,
          inUniverse: edit.inUniverse,
        },
  );
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [sharesText, setSharesText] = useState(
    edit === null ? "" : String(edit.shares),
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

  const ticker = tickerText.trim().toUpperCase();
  const shares = parseShares(sharesText);
  const cash = parseCents(cashText);
  const cashValid = cash !== null && cash >= 0;
  const receivedSomething = (shares ?? 0) > 0 || (cash ?? 0) > 0;
  const dateValid =
    fixed !== null || (today !== null && date !== "" && date <= today);
  const isTickerResolved = resolved !== null && resolved.symbol === ticker;
  const canSave =
    isTickerResolved &&
    shares !== null &&
    cashValid &&
    receivedSomething &&
    dateValid &&
    parentSymbol !== "" &&
    ticker !== parentSymbol &&
    saving === null;

  const lookUp = () => {
    if (ticker === "") return;
    setLookingUp(true);
    setLookupError(null);
    setResolved(null);
    postJson<ResolvedTicker>("/api/spin-offs/resolve", { symbol: ticker })
      .then((answer) => {
        setResolved(answer);
        setLookingUp(false);
      })
      .catch((cause: unknown) => {
        setLookupError(refusalText(cause));
        setLookingUp(false);
      });
  };

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        const values = {
          parentSymbol,
          date,
          newSymbol: ticker,
          shares,
          cashUsd: cash,
        };
        send(
          "save",
          edit === null ? "/api/spin-offs" : "/api/spin-offs/edit",
          edit === null
            ? values
            : {
                ...values,
                was: {
                  parentSymbol: edit.parentSymbol,
                  date: edit.date,
                  newSymbol: edit.newSymbol,
                },
              },
        );
      }}
    >
      {fixed === null && parents !== null && today !== null ? (
        <>
          <Select
            label={t({ en: "Parent company", zh: "母公司" })}
            description={t({
              en: "The stock whose company gave you the new shares.",
              zh: "给你发新公司股票的那家公司。",
            })}
            options={parents.map((stock) => ({
              value: stock.symbol,
              label: `${stock.symbol} · ${stock.name}`,
            }))}
            value={parentSymbol}
            onChange={(event) => {
              setParentSymbol(event.target.value);
            }}
          />
          <DateField
            label={t({ en: "Date of the spin-off", zh: "分拆日期" })}
            description={t({
              en: "The day the spin-off took effect, as your broker records it.",
              zh: "分拆生效的那一天，以券商的记录为准。",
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
          {t({
            en: "Spin-off of {parent} on {date}",
            zh: "{parent} 于 {date} 分拆上市",
          })
            .replace("{parent}", parentSymbol)
            .replace("{date}", displayDate(date, locale, "weekday"))}
        </Text>
      )}
      <div css={stack.tight}>
        <TextField
          label={t({ en: "New company's ticker", zh: "新公司的股票代码" })}
          description={t({
            en: "As your broker shows it, such as SOLS.",
            zh: "按券商显示填写，例如 SOLS。",
          })}
          value={tickerText}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          status={
            isTickerResolved
              ? resolved.inUniverse
                ? t({
                    en: "{name}: in the S&P 500, so the fund may also buy more.",
                    zh: "{name}：属于标普 500，基金之后也可以加仓。",
                  }).replace("{name}", resolved.name)
                : t({
                    en: "{name}: not in the S&P 500, so the fund may sell it and never buy it.",
                    zh: "{name}：不在标普 500 内，基金可以卖出，不能买入。",
                  }).replace("{name}", resolved.name)
              : ""
          }
          error={
            lookupError ??
            (ticker !== "" && ticker === parentSymbol
              ? t({
                  en: "The new company's ticker cannot be the parent's.",
                  zh: "新公司的代码不能和母公司相同。",
                })
              : undefined)
          }
          onChange={(event) => {
            setTickerText(event.target.value);
            setLookupError(null);
          }}
          onBlur={() => {
            if (!isTickerResolved && ticker !== "") lookUp();
          }}
        />
        <div>
          <Button
            look="outline"
            size="sm"
            type="button"
            icon={<MagnifyingGlassIcon weight="bold" />}
            loading={lookingUp}
            disabled={ticker === "" || isTickerResolved}
            onClick={lookUp}
          >
            {t({ en: "Look up the company", zh: "查询公司名称" })}
          </Button>
        </div>
      </div>
      <TextField
        label={t({ en: "Whole shares received", zh: "收到的整股数" })}
        description={t({
          en: "The shares of the new company in your account. The data source cannot tell how many: its ratio is the change in price, not the shares given.",
          zh: "账户里新公司的股数。数据源给不出这个数：它的比例是股价的变化，不是分到的股数。",
        })}
        inputMode="numeric"
        value={sharesText}
        error={
          sharesText.trim() === "" || shares !== null
            ? undefined
            : t({
                en: "Enter a whole number, zero or more.",
                zh: "请输入不小于 0 的整数。",
              })
        }
        onChange={(event) => {
          setSharesText(event.target.value);
        }}
      />
      <TextField
        label={t({
          en: "Cash for the part of a share",
          zh: "零股折现金额",
        })}
        description={t({
          en: "What the broker paid for a part of a share of the new company, in USD, or zero.",
          zh: "券商为不足一股的部分支付的美元金额，没有就填 0。",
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
      <Callout intent="warning">
        {t({
          en: "Check the ticker, the company name and the numbers against your broker first. A wrong spin-off can be changed or deleted in the journal. From then on the portfolio manager decides how and when to sell the new shares.",
          zh: "请先对照券商核对代码、公司名称和数字。录错的分拆可以在日志里修改或删除。录入之后，新公司的股票怎么卖、什么时候卖，由基金经理决定。",
        })}
      </Callout>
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
              send("remove", "/api/spin-offs/remove", {
                parentSymbol: edit.parentSymbol,
                date: edit.date,
                newSymbol: edit.newSymbol,
              });
            }}
          >
            {t({ en: "Delete the spin-off", zh: "删除这条分拆" })}
          </Button>
        )}
        <Button
          look="primary"
          type="submit"
          loading={saving === "save"}
          disabled={!canSave}
        >
          {edit === null
            ? t({ en: "Record the spin-off", zh: "录入分拆" })
            : t({ en: "Save", zh: "保存" })}
        </Button>
      </FormFooter>
    </form>
  );
}
