"use client";

import { RepeatIcon } from "@phosphor-icons/react/dist/ssr/Repeat";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { displayDay } from "../domain/dates/display-day.ts";
import { detectRecurring } from "../transactions/detect-recurring.ts";
import { recurringRuleFromTransaction } from "../transactions/recurring-rule-from-transaction.ts";
import { recurringRuleDeclines } from "./recurring-rule-declines.ts";
import type { TransactionForm } from "./use-transaction-form.ts";

export function useRecurringRuleOffer(form: TransactionForm) {
  const { data, store, undoable, existing, shownOf, setFailure, saveFailed } =
    form;
  const locale = useLocale();
  const [recurringRuleOffer, setRecurringRuleOffer] = useState<
    "open" | "declined"
  >("open");
  const toastRecurringRule = t({
    en: "Recurring rule added",
    zh: "已添加周期规则",
  });

  const pattern =
    existing && existing.status === "posted" && existing.payeeId !== null
      ? detectRecurring(
          existing,
          data.byPayee.get(existing.payeeId) ?? [],
          shownOf,
        )
      : null;
  const payeeHasRecurringRule =
    existing?.payeeId != null &&
    data.recurringRules.some(
      (recurringRule) => recurringRule.template.payeeId === existing.payeeId,
    );
  const showRecurringRuleOffer =
    pattern !== null &&
    !payeeHasRecurringRule &&
    existing?.recurringRuleId === null &&
    recurringRuleOffer === "open" &&
    existing.payeeId !== null &&
    !recurringRuleDeclines.has(existing.payeeId);

  const cadenceLabels = {
    week: t({ en: "every week", zh: "每周" }),
    month: t({ en: "every month", zh: "每月" }),
    year: t({ en: "every year", zh: "每年" }),
  };

  const makeRecurringRule = () => {
    if (!existing) return;
    const payee =
      existing.payeeId === null
        ? undefined
        : data.lookups.payeeById.get(existing.payeeId);
    const category =
      existing.categoryId === null
        ? undefined
        : data.lookups.categoryById.get(existing.categoryId);
    const recurringRuleId = crypto.randomUUID();
    const args = recurringRuleFromTransaction({
      recurringRuleId,
      name: payee?.name ?? category?.name ?? existing.note.slice(0, 60),
      transaction: existing,
      entries: data.entriesByTransaction.get(existing.id) ?? [],
      tagIds: data.tagIdsByTransaction.get(existing.id) ?? [],
      pattern,
      today: data.today,
    });
    try {
      store.applyLocal({ name: "upsertRecurringRule", args });
    } catch {
      setFailure(saveFailed);
      return;
    }
    setRecurringRuleOffer("declined");
    undoable(
      `${toastRecurringRule} · ${cadenceLabels[args.unit ?? "month"]} · ${displayDay(args.startsOn ?? data.today, locale, "weekday")}`,
      [
        {
          name: "upsertRecurringRule",
          args: { id: recurringRuleId, deleted: true },
        },
      ],
    );
  };

  const decline = () => {
    if (existing?.payeeId) recurringRuleDeclines.add(existing.payeeId);
    setRecurringRuleOffer("declined");
  };

  return {
    offeredCadence: showRecurringRuleOffer ? cadenceLabels[pattern.unit] : null,
    makeRecurringRule,
    decline,
  };
}

interface RecurringRuleOfferProps {
  cadence: string;
  onMake: () => void;
  onDecline: () => void;
}

export function RecurringRuleOffer({
  cadence,
  onMake,
  onDecline,
}: RecurringRuleOfferProps) {
  return (
    <Callout
      intent="info"
      icon={<RepeatIcon weight="bold" />}
      title={t({
        en: "This looks like it repeats",
        zh: "这笔交易似乎会重复",
      })}
    >
      <div css={stack.tight}>
        <span>
          {`${t({
            en: "Same amount ",
            zh: "金额相同，",
          })}${cadence}${t({
            en: ". Make it a recurring rule so it shows up as Expected?",
            zh: "。设为周期规则，以后提前生成待确认交易？",
          })}`}
        </span>
        <div css={cluster.tight}>
          <Button size="sm" onClick={onMake}>
            {t({ en: "Make it a recurring rule", zh: "设为周期规则" })}
          </Button>
          <Button size="sm" look="ghost" onClick={onDecline}>
            {t({ en: "Not this one", zh: "不用了" })}
          </Button>
        </div>
      </div>
    </Callout>
  );
}
