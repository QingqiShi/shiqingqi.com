"use client";

import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Sheet } from "@tuja/ui/components/sheet";
import { TextField } from "@tuja/ui/components/text-field";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { commission } from "../ledger/commission.ts";
import type { FillFormOrder } from "../views/fill-form.ts";
import { displayDate } from "./display-date.ts";
import { useRefusalText } from "./use-refusal-text.ts";

function parseNumber(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  return text.trim() === "" || !Number.isFinite(value) ? null : value;
}

/** A recorded fill that the form changes: its id and the commission recorded. */
export interface FillFormEdit {
  fillId: string;
  fee: number;
}

/**
 * The form in which the owner records a fill of an order, prefilled with
 * the shares still open and the limit, with an optional note for the team.
 * With `edit` it changes a recorded fill: it starts with what was
 * recorded, and can also take the fill out.
 */
export function FillForm({
  order,
  edit,
  onClose,
}: {
  order: FillFormOrder;
  edit?: FillFormEdit;
  onClose: () => void;
}) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const locale = useLocale();
  const { prefill } = order;
  const [quantity, setQuantity] = useState(String(prefill.quantity));
  const [price, setPrice] = useState(String(prefill.price));
  const [filledOn, setFilledOn] = useState(prefill.filledOn);
  /** Null until the owner types a commission: it then follows the shares and the price. */
  const [feeText, setFeeText] = useState<string | null>(
    edit === undefined ? null : edit.fee.toFixed(2),
  );
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<"fill" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (which: "fill" | "remove", route: string, body: object = {}) => {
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

  const quantityValue = parseNumber(quantity);
  const priceValue = parseNumber(price);
  const quantityValid =
    quantityValue !== null &&
    Number.isInteger(quantityValue) &&
    quantityValue > 0 &&
    quantityValue <= order.open;
  const priceValid = priceValue !== null && priceValue > 0;
  const estimatedFee =
    quantityValid && priceValid ? commission(quantityValue, priceValue) : null;
  const shownFee =
    feeText ?? (estimatedFee === null ? "" : estimatedFee.toFixed(2));
  const feeValue = parseNumber(shownFee);
  const feeValid =
    feeValue !== null &&
    feeValue >= 0 &&
    Math.abs(feeValue * 100 - Math.round(feeValue * 100)) < 1e-6;
  const dateValid =
    filledOn !== "" && filledOn >= order.from && filledOn <= order.through;

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!quantityValid || !priceValid || !feeValid || !dateValid) return;
        send(
          "fill",
          edit === undefined
            ? `/api/orders/${order.id}/fill`
            : `/api/fills/${edit.fillId}`,
          {
            quantity: quantityValue,
            price: priceValue,
            fee: feeValue,
            filledOn,
            ...(edit === undefined && note.trim() !== ""
              ? { note: note.trim() }
              : {}),
          },
        );
      }}
    >
      <TextField
        label={t({ en: "Shares that filled", zh: "成交股数" })}
        description={(order.open === order.quantity
          ? t({
              en: "At most {n}. If only a part filled, the rest stays open.",
              zh: "最多 {n} 股。只成交了一部分的话，其余部分继续挂着。",
            })
          : t({
              en: "At most {n}, the shares of the order not yet recorded as filled.",
              zh: "最多 {n} 股，即这笔订单还没有录入成交的股数。",
            })
        ).replace("{n}", order.open.toLocaleString("en-GB"))}
        inputMode="numeric"
        value={quantity}
        error={
          quantityValid
            ? undefined
            : t({
                en: "Enter a whole number of shares, up to the shares still open.",
                zh: "请输入不超过剩余股数的整数股数。",
              })
        }
        onChange={(event) => {
          setQuantity(event.target.value);
        }}
      />
      <TextField
        label={t({ en: "Price per share", zh: "每股成交价" })}
        description={t({
          en: "In USD, as the broker shows it.",
          zh: "以美元计，与券商显示的一致。",
        })}
        inputMode="decimal"
        value={price}
        leading="$"
        error={
          priceValid
            ? undefined
            : t({ en: "Enter the price.", zh: "请输入价格。" })
        }
        onChange={(event) => {
          setPrice(event.target.value);
        }}
      />
      <TextField
        label={t({ en: "Commission", zh: "手续费" })}
        description={
          edit === undefined
            ? t({
                en: "Filled in at the broker's fixed rate for these shares and this price. If the broker charged another amount, enter that.",
                zh: "已按券商固定费率和上面的股数、价格算好。如果券商收取的金额不同，请改成实际金额。",
              })
            : t({
                en: "As recorded. Enter what the broker charged.",
                zh: "这是录入时的金额。请填写券商实际收取的金额。",
              })
        }
        inputMode="decimal"
        value={shownFee}
        leading="$"
        error={
          feeValid
            ? undefined
            : t({
                en: "Enter the commission in USD, zero or more.",
                zh: "请输入手续费（美元，0 或以上）。",
              })
        }
        onChange={(event) => {
          setFeeText(event.target.value);
        }}
      />
      <DateField
        label={t({ en: "Day it filled", zh: "成交日期" })}
        description={(order.from === order.through
          ? t({
              en: "So far it can only be {from}.",
              zh: "目前只能是 {from}。",
            })
          : t({
              en: "Between {from} and {to}.",
              zh: "在 {from} 至 {to} 之间。",
            })
        )
          .replace("{from}", displayDate(order.from, locale, "weekday"))
          .replace("{to}", displayDate(order.through, locale, "weekday"))}
        min={order.from}
        max={order.through}
        value={filledOn}
        onValueChange={setFilledOn}
        error={
          dateValid
            ? undefined
            : t({
                en: "Pick a day the order was live.",
                zh: "请选择订单有效期内的一天。",
              })
        }
      />
      {edit === undefined ? (
        <Textarea
          label={t({ en: "Note for the team", zh: "给团队的留言" })}
          description={t({
            en: "Optional. Such as an obstacle at the broker, or a wrong price in the order.",
            zh: "可以不填。例如在券商处遇到的阻碍，或者订单里算错的价格。",
          })}
          value={note}
          autoGrow
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      ) : null}
      {error === null ? null : <Callout intent="destructive">{error}</Callout>}
      <FormFooter>
        <Button look="ghost" type="button" onClick={onClose}>
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        {edit === undefined ? null : (
          <Button
            look="outline"
            type="button"
            loading={saving === "remove"}
            disabled={saving !== null}
            onClick={() => {
              send("remove", `/api/fills/${edit.fillId}/remove`);
            }}
          >
            {t({ en: "Take out this fill", zh: "删除这笔成交" })}
          </Button>
        )}
        <Button
          look="primary"
          type="submit"
          loading={saving === "fill"}
          disabled={
            !quantityValid ||
            !priceValid ||
            !feeValid ||
            !dateValid ||
            saving !== null
          }
        >
          {edit === undefined
            ? t({ en: "Record the fill", zh: "记录成交" })
            : t({ en: "Save", zh: "保存" })}
        </Button>
      </FormFooter>
    </form>
  );
}

/** A sheet to record how an order filled, or with `edit` to change a recorded fill. */
export function FillSheet({
  order,
  edit,
  isOpen,
  onClose,
}: {
  order: FillFormOrder;
  edit?: FillFormEdit;
  isOpen: boolean;
  onClose: () => void;
}) {
  const title =
    order.side === "buy"
      ? t({ en: "Bought {symbol}", zh: "买入 {symbol}" })
      : t({ en: "Sold {symbol}", zh: "卖出 {symbol}" });
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t({ en: "Close", zh: "关闭" })}
      title={title.replace("{symbol}", order.symbol)}
    >
      <FillForm order={order} edit={edit} onClose={onClose} />
    </Sheet>
  );
}
