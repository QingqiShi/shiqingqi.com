"use client";

import { ApiError } from "@tuja/auth-ui/api-error";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { DateField } from "@tuja/ui/components/date-field";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { TextField } from "@tuja/ui/components/text-field";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { z } from "zod";
import { commission } from "../ledger/commission.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { formatShares } from "../orders/format-price.ts";
import type { FillFormOrder } from "../views/fill-form.ts";
import { Denied } from "./denied.tsx";
import { displayDate } from "./display-date.ts";
import { FormSheet, type FormSheetState } from "./form-sheet.tsx";
import { formatMoney } from "./format-money.ts";
import { useUserSave } from "./use-user-save.ts";

function parseNumber(text: string): number | null {
  const value = Number(text.replaceAll(",", "").trim());
  return text.trim() === "" || !Number.isFinite(value) ? null : value;
}

/** A recorded fill that the form changes: its id and its recorded commission. */
export interface FillFormEdit {
  fillId: string;
  fee: number;
}

const recordAnswer = z.object({ fillId: z.uuid() });

/**
 * The fills recorded from this page. A page loaded before its last refresh
 * may not list them yet, so the next record sends their ids as `seen`.
 */
const recordedHere = new Set<string>();

const recordedMeanwhile = z.object({
  recorded: z.object({ fillId: z.uuid(), fee: z.number() }),
});

/** The fill that the server's denial of a record names as recorded since the form opened (`recordFill`). */
function recordedIn(cause: unknown): FillFormEdit | null {
  if (!(cause instanceof ApiError)) return null;
  const parsed = recordedMeanwhile.safeParse(cause.body);
  return parsed.success ? parsed.data.recorded : null;
}

/**
 * The form where the user records a fill of an order. It is prefilled with
 * the shares still open and the limit price, and has an optional note for the
 * team. With `edit`, it changes a recorded fill: it starts with the recorded
 * values, and can also delete the fill. When another device recorded a fill
 * of the order after this form opened, the server denies the record, and the
 * form then changes that fill with the values the user entered.
 */
export function FillForm({
  order: loaded,
  edit,
  onClose,
}: {
  order: FillFormOrder;
  edit?: FillFormEdit;
  onClose: () => void;
}) {
  const locale = useLocale();
  // The page refreshes under an open form when another device saves. The
  // form keeps the order as it was when it opened. Its record is then denied,
  // because the order has a fill that the form did not show. The form then
  // changes that fill, and the shares it allows are right for that, because
  // they leave that fill out.
  const [order] = useState(loaded);
  const { prefill } = order;
  const [quantity, setQuantity] = useState(String(prefill.quantity));
  const [price, setPrice] = useState(String(prefill.price));
  const [filledOn, setFilledOn] = useState(prefill.filledOn);
  /** Null until the user types a commission. Until then, the commission follows the shares and the price. */
  const [feeText, setFeeText] = useState<string | null>(
    edit === undefined ? null : edit.fee.toFixed(2),
  );
  const [note, setNote] = useState("");
  const [replacing, setReplacing] = useState<FillFormEdit | null>(null);
  const target = edit ?? replacing;
  const { save, saving, error } = useUserSave<"fill" | "remove">(
    (answer) => {
      const recorded = recordAnswer.safeParse(answer);
      if (recorded.success) recordedHere.add(recorded.data.fillId);
      onClose();
    },
    (cause) => {
      const recorded = recordedIn(cause);
      if (recorded !== null) setReplacing(recorded);
    },
  );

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
  const feeValid = feeValue !== null && feeValue >= 0;
  const recordedFee = feeValid ? roundCents(feeValue) : null;
  const roundedText = t({
    en: "Recorded to the cent, as {fee}.",
    zh: "按美分记为 {fee}。",
  });
  const dateValid =
    filledOn !== "" && filledOn >= order.from && filledOn <= order.through;

  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (!quantityValid || !priceValid || !feeValid || !dateValid) return;
        save(
          "fill",
          target === null
            ? `/api/orders/${order.id}/fill`
            : `/api/fills/${target.fillId}`,
          {
            quantity: quantityValue,
            price: priceValue,
            fee: feeValue,
            filledOn,
            ...(target === null
              ? { seen: [...order.recorded, ...recordedHere] }
              : {}),
            ...(edit === undefined && note.trim() !== ""
              ? { note: note.trim() }
              : {}),
          },
        );
      }}
    >
      <TextField
        readOnly={saving !== null}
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
        ).replace("{n}", formatShares(order.open))}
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
        readOnly={saving !== null}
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
        readOnly={saving !== null}
        label={t({ en: "Commission", zh: "手续费" })}
        description={[
          edit === undefined
            ? t({
                en: "Filled in at the broker's fixed rate for these shares and this price. If the broker charged another amount, enter that.",
                zh: "已按券商固定费率和上面的股数、价格算好。如果券商收取的金额不同，请改成实际金额。",
              })
            : t({
                en: "As recorded. Enter what the broker charged.",
                zh: "这是录入时的金额。请填写券商实际收取的金额。",
              }),
          recordedFee !== null && recordedFee !== feeValue
            ? roundedText.replace("{fee}", formatMoney(recordedFee))
            : null,
        ]
          .filter((part) => part !== null)
          .join(locale === "zh" ? "" : " ")}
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
        readOnly={saving !== null}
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
          readOnly={saving !== null}
          label={t({ en: "Note for the team", zh: "给团队的留言" })}
          description={t({
            en: "Optional. For example, a problem at the broker, or a wrong price in the order.",
            zh: "可以不填。例如在券商处遇到的阻碍，或者订单里算错的价格。",
          })}
          value={note}
          autoGrow
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      ) : null}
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
        {edit === undefined ? null : (
          <Button
            look="outline"
            type="button"
            loading={saving === "remove"}
            disabled={saving !== null}
            onClick={() => {
              save("remove", `/api/fills/${edit.fillId}/remove`);
            }}
          >
            {t({ en: "Delete this fill", zh: "删除这笔成交" })}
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
          {target === null
            ? t({ en: "Record the fill", zh: "记录成交" })
            : t({ en: "Save", zh: "保存" })}
        </Button>
      </FormFooter>
    </form>
  );
}

/** The title over a fill form. */
export function useFillTitle() {
  const bought = t({ en: "Bought {symbol}", zh: "买入 {symbol}" });
  const sold = t({ en: "Sold {symbol}", zh: "卖出 {symbol}" });
  return (order: Pick<FillFormOrder, "side" | "symbol">) =>
    (order.side === "buy" ? bought : sold).replace("{symbol}", order.symbol);
}

/** A sheet to record how an order filled, or with `edit` to change a recorded fill. */
export function FillSheet({
  order,
  edit,
  form,
}: {
  order: FillFormOrder;
  edit?: FillFormEdit;
  form: FormSheetState;
}) {
  const fillTitle = useFillTitle();
  return (
    <FormSheet form={form} title={fillTitle(order)}>
      <FillForm order={order} edit={edit} onClose={form.close} />
    </FormSheet>
  );
}
