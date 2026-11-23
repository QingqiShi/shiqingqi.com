"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/ssr/ArrowsMerge";
import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/ssr/ArrowsSplit";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Card } from "@tuja/ui/components/card";
import { CardDescription } from "@tuja/ui/components/card-description";
import { CardHeader } from "@tuja/ui/components/card-header";
import { CardTitle } from "@tuja/ui/components/card-title";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { RadioGroup } from "@tuja/ui/components/radio-group";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DeskView } from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { SpinOffForm } from "./spin-off-form.tsx";
import { useRefusalText } from "./use-refusal-text.ts";

type SplitView = DeskView["splits"][number];
type SplitAnswer = "applied" | "notAtBroker";

function parseCents(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? value : null;
}

/** A usual split has a small number on one side, as in 4 for 1 or 1 for 10. */
const UNUSUAL_RATIO_SIDE = 10;

const count = (n: number) => n.toLocaleString("en-GB");
const fractionText = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 4 });

/**
 * The sheet in which the owner confirms a split as the broker shows it,
 * with the cash for a part of a share, says that the broker shows no
 * split, or says that it was a spin-off. With `answer` it changes the
 * recorded answer: the two answers and the cash, and starts with the
 * recorded ones.
 */
export function SplitForm({
  split,
  unusual,
  answer: recordedAnswer,
  onClose,
  onSpinOff,
}: {
  split: Pick<
    SplitView,
    | "symbol"
    | "date"
    | "numerator"
    | "denominator"
    | "sharesBefore"
    | "sharesAfter"
    | "fractionalShares"
    | "cashUsd"
  >;
  /** The ratio is not that of a usual split: a spin-off is the likely cause, so those answers come first. */
  unusual: boolean;
  answer?: SplitAnswer;
  onClose: () => void;
  onSpinOff?: () => void;
}) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const locale = useLocale();
  const reverse = split.numerator < split.denominator;
  const hasFraction = split.fractionalShares > 0;
  const [cashText, setCashText] = useState(
    split.cashUsd === null ? "" : split.cashUsd.toFixed(2),
  );
  const [answer, setAnswer] = useState<SplitAnswer>(
    recordedAnswer ?? "applied",
  );
  const [saving, setSaving] = useState<"confirm" | "notAtBroker" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (body: { cashUsd: number; notAtBroker?: boolean }) => {
    setSaving(body.notAtBroker ? "notAtBroker" : "confirm");
    setError(null);
    postJson(
      recordedAnswer === undefined ? "/api/splits" : "/api/splits/edit",
      {
        symbol: split.symbol,
        date: split.date,
        ...body,
      },
    )
      .then(() => {
        onClose();
        router.refresh();
      })
      .catch((cause: unknown) => {
        setError(refusalText(cause));
        setSaving(null);
      });
  };

  const cash = hasFraction ? parseCents(cashText) : 0;
  const cashValid = cash !== null && cash >= 0;
  const date = displayDate(split.date, locale, "weekday");
  const sharesLine = (
    split.sharesAfter === 0
      ? t({
          en: "Less than one new share is left: the position ends",
          zh: "{before} 股不足 1 股新股：这笔持仓结束",
        })
      : t({
          en: "From {before} to {after} shares",
          zh: "{before} 股变为 {after} 股",
        })
  )
    .replace("{before}", count(split.sharesBefore))
    .replace("{after}", count(split.sharesAfter));
  const ratioLine = (
    <div css={stack.text}>
      <Text as="p" look="body" numeric>
        {t({
          en: "{date}: {numerator} new shares for {denominator} old",
          zh: "{date}：每 {denominator} 股旧股换 {numerator} 股新股",
        })
          .replace("{date}", date)
          .replace("{numerator}", count(split.numerator))
          .replace("{denominator}", count(split.denominator))}
      </Text>
    </div>
  );

  const cashField = hasFraction ? (
    <TextField
      label={t({
        en: "Cash for the part of a share",
        zh: "零股折现金额",
      })}
      description={(recordedAnswer !== undefined
        ? t({
            en: "{fraction} of a share is left over, which the broker pays in cash. Enter what the broker paid, in USD, or zero.",
            zh: "剩下 {fraction} 股零股，由券商折成现金。请填写券商实际支付的美元金额，没有就填 0。",
          })
        : split.cashUsd === null
          ? t({
              en: "{fraction} of a share is left over, which the broker pays in cash. The close of the split's date is not stored yet: enter what the broker paid, in USD, or zero.",
              zh: "剩下 {fraction} 股零股，由券商折成现金。拆股当天的收盘价还没有存下来：请输入券商实际支付的美元金额，没有就填 0。",
            })
          : t({
              en: "{fraction} of a share is left over, which the broker pays in cash. Filled in at the close of the split's date; enter what the broker paid, in USD, or zero.",
              zh: "剩下 {fraction} 股零股，由券商折成现金。已按拆股当天的收盘价算好；请改成券商实际支付的美元金额，没有就填 0。",
            })
      ).replace("{fraction}", fractionText(split.fractionalShares))}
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
  ) : null;
  const errorCallout =
    error === null ? null : <Callout intent="destructive">{error}</Callout>;

  if (recordedAnswer !== undefined) {
    const applied = answer === "applied";
    return (
      <form
        css={stack.group}
        onSubmit={(event) => {
          event.preventDefault();
          if (applied && !cashValid) return;
          send(
            applied
              ? { cashUsd: cash ?? 0 }
              : { cashUsd: 0, notAtBroker: true },
          );
        }}
      >
        {ratioLine}
        <RadioGroup
          aria-label={t({ en: "What your broker shows", zh: "券商显示的情况" })}
          options={[
            {
              value: "applied",
              label: reverse
                ? t({ en: "The reverse split", zh: "合股" })
                : t({ en: "The split", zh: "拆股" }),
              description: sharesLine,
            },
            {
              value: "notAtBroker",
              label: t({
                en: "My broker shows no split",
                zh: "券商没有显示拆股",
              }),
              description: t({
                en: "The book keeps its {before} shares.",
                zh: "账本里的 {before} 股保持不变。",
              }).replace("{before}", count(split.sharesBefore)),
            },
          ]}
          value={answer}
          onChange={setAnswer}
        />
        {applied ? cashField : null}
        {errorCallout}
        <FormFooter>
          <Button look="ghost" type="button" onClick={onClose}>
            {t({ en: "Cancel", zh: "取消" })}
          </Button>
          <Button
            look="primary"
            type="submit"
            loading={saving !== null}
            disabled={(applied && !cashValid) || saving !== null}
          >
            {t({ en: "Save", zh: "保存" })}
          </Button>
        </FormFooter>
      </form>
    );
  }

  const splitAnswer = (
    <>
      <div css={stack.text}>
        <Text as="p" look="body" weight="semibold" numeric>
          {sharesLine}
        </Text>
      </div>
      {cashField}
      {errorCallout}
      <FormFooter>
        <Button look="ghost" type="button" onClick={onClose}>
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        <Button
          look={unusual ? "outline" : "primary"}
          type="submit"
          loading={saving === "confirm"}
          disabled={!cashValid || saving !== null}
        >
          {reverse
            ? t({ en: "Confirm the reverse split", zh: "确认合股" })
            : t({ en: "Confirm the split", zh: "确认拆股" })}
        </Button>
      </FormFooter>
    </>
  );
  const otherAnswers = (
    <div css={stack.item}>
      <Text as="p" look="bodySmall" tone="muted" measure="none">
        {t({
          en: "The data source also records a spin-off as a split with an unusual ratio. If your broker shows the same number of shares as before, say so: the book keeps its shares.",
          zh: "数据源有时会把分拆上市也记成比例很怪的拆股。如果券商那边股数没有变，请点下面这个按钮：账本里的股数保持不变。",
        })}
      </Text>
      <div>
        <Button
          look="outline"
          type="button"
          loading={saving === "notAtBroker"}
          disabled={saving !== null}
          onClick={() => {
            send({ cashUsd: 0, notAtBroker: true });
          }}
        >
          {t({
            en: "My broker shows no split",
            zh: "券商没有显示拆股",
          })}
        </Button>
      </div>
      <Text as="p" look="bodySmall" tone="muted" measure="none">
        {t({
          en: "If you also got shares of a new company, it was a spin-off: record them, and the fund holds them from {date}.",
          zh: "如果你还收到了新公司的股票，那就是分拆上市：录入之后，基金从 {date} 起持有这些股票。",
        }).replace("{date}", date)}
      </Text>
      <div>
        <Button
          look={unusual ? "primary" : "ghost"}
          type="button"
          disabled={saving !== null}
          onClick={onSpinOff}
        >
          {t({
            en: "It was a spin-off",
            zh: "这是分拆上市",
          })}
        </Button>
      </div>
    </div>
  );

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!cashValid) return;
        send({ cashUsd: cash });
      }}
    >
      {ratioLine}
      {unusual ? (
        <>
          {otherAnswers}
          <Text as="p" look="bodySmall" tone="muted" measure="none">
            {t({
              en: "If your broker does show a different number of shares, it was a split: confirm it below.",
              zh: "如果券商显示的股数确实变了，那就是真的拆股，在下面确认。",
            })}
          </Text>
          {splitAnswer}
        </>
      ) : (
        <>
          {splitAnswer}
          {otherAnswers}
        </>
      )}
    </form>
  );
}

/**
 * A split of the data on shares the fund held: what the data shows, and
 * the sheet in which the owner confirms what the broker shows.
 */
export function SplitCard({ split }: { split: SplitView }) {
  const locale = useLocale();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [spinOff, setSpinOff] = useState(false);
  const reverse = split.numerator < split.denominator;
  const unusual =
    Math.min(split.numerator, split.denominator) > UNUSUAL_RATIO_SIDE;
  const title = (
    reverse
      ? t({ en: "{symbol} reverse split", zh: "{symbol} 合股" })
      : t({ en: "{symbol} split", zh: "{symbol} 拆股" })
  ).replace("{symbol}", split.symbol);
  const date = displayDate(split.date, locale, "weekday");
  return (
    <Card>
      <div css={stack.item}>
        <CardHeader>
          <CardTitle level={3}>{title}</CardTitle>
          <CardDescription>
            {t({
              en: "{name} · {date} · {numerator} for {denominator}",
              zh: "{name} · {date} · {denominator} 换 {numerator}",
            })
              .replace("{name}", split.name)
              .replace("{date}", date)
              .replace("{numerator}", count(split.numerator))
              .replace("{denominator}", count(split.denominator))}
          </CardDescription>
        </CardHeader>
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {(unusual
            ? t({
                en: "The market data shows a change of {numerator} for {denominator} on {date}. The book changes only when you answer with what your broker shows.",
                zh: "市场数据显示 {date} 有一次每 {denominator} 股换 {numerator} 股的变动。你按券商显示回答后，账本才会改变。",
              })
            : reverse
              ? t({
                  en: "The market data shows a reverse split of {numerator} for {denominator} on {date}: the fund's holding goes from {before} to {after} shares. The share count in the book changes only when you confirm what your broker shows.",
                  zh: "市场数据显示 {date} 合股，每 {denominator} 股换 {numerator} 股：基金的 {before} 股变为 {after} 股。你按券商显示确认后，账本里的股数才会改变。",
                })
              : t({
                  en: "The market data shows a split of {numerator} for {denominator} on {date}: the fund's holding goes from {before} to {after} shares. The share count in the book changes only when you confirm what your broker shows.",
                  zh: "市场数据显示 {date} 拆股，每 {denominator} 股换 {numerator} 股：基金的 {before} 股变为 {after} 股。你按券商显示确认后，账本里的股数才会改变。",
                })
          )
            .replace("{numerator}", count(split.numerator))
            .replace("{denominator}", count(split.denominator))
            .replace("{date}", date)
            .replace("{before}", count(split.sharesBefore))
            .replace("{after}", count(split.sharesAfter))}
          {unusual
            ? null
            : t({
                en: " Until then the count is the old one and the value is converted at this ratio, so the fund's value is right.",
                zh: "在此之前股数仍是旧的，市值已按这个比例折算，所以净值不受影响。",
              })}
        </Text>
        {unusual ? (
          <Callout intent="warning">
            {t({
              en: "This ratio is not that of a usual split. The data source also records a spin-off this way, and then the value shown for this position is not right until you answer. Look at your broker first: if the number of shares is the same as before and you got shares of a new company, open the card and record the spin-off. If nothing else changed, say that your broker shows no split.",
              zh: "这个比例不像普通的拆股或合股。数据源也会把分拆上市记成这样，那样的话在你回答之前，这笔持仓显示的市值并不准。请先看券商：如果股数没有变、又收到了新公司的股票，点开后选“这是分拆上市”并录入；如果什么都没变，选“券商没有显示拆股”。",
            })}
          </Callout>
        ) : null}
        {split.corrected ? (
          <Text as="p" look="bodySmall" tone="muted" measure="none">
            {t({
              en: "The team corrected this ratio. The Risk page shows the source's value and the basis, and you can revoke the correction there.",
              zh: "这个比例被团队更正过。风险页的“数据更正”里有数据源的原值和更正依据，你可以在那里撤销。",
            })}
          </Text>
        ) : null}
        <div>
          <Button
            look="primary"
            icon={
              reverse ? (
                <ArrowsMergeIcon weight="bold" />
              ) : (
                <ArrowsSplitIcon weight="bold" />
              )
            }
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            {t({ en: "Confirm it", zh: "确认" })}
          </Button>
        </div>
      </div>
      <Sheet
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setSpinOff(false);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={
          spinOff
            ? t({
                en: "{symbol} spin-off",
                zh: "{symbol} 分拆上市",
              }).replace("{symbol}", split.symbol)
            : title
        }
      >
        {spinOff ? (
          <SpinOffForm
            parent={{ symbol: split.symbol, date: split.date }}
            onClose={() => {
              setSheetOpen(false);
              setSpinOff(false);
            }}
          />
        ) : (
          <SplitForm
            split={split}
            unusual={unusual}
            onClose={() => {
              setSheetOpen(false);
            }}
            onSpinOff={() => {
              setSpinOff(true);
            }}
          />
        )}
      </Sheet>
    </Card>
  );
}
