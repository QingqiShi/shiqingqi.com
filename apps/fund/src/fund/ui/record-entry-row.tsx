"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { useState, type ReactNode } from "react";
import type { CorrectableSymbol } from "../views/load-close-corrections.ts";
import type { EntryChoices } from "../views/load-entry-choices.ts";
import { CorrectionForm } from "./close-corrections.tsx";
import { DividendForm } from "./dividend-form.tsx";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { OwnSplitForm } from "./own-split-form.tsx";
import { SpinOffForm } from "./spin-off-form.tsx";
import { useStepLeads } from "./use-step-leads.ts";

type Entry = "dividend" | "split" | "spinOff" | "correction";

/**
 * A row that opens a sheet where the user records what the market data may
 * not show: the user picks what happened, and the sheet then shows its form.
 * A dividend, a split or a cancelled order that the app knows of waits in
 * the to-do instead.
 */
export function RecordEntryRow({
  choices,
  symbols,
  today,
}: {
  choices: EntryChoices;
  /** The stocks and the index whose closes the user can correct. */
  symbols: readonly CorrectableSymbol[];
  today: string;
}) {
  const sheet = useFormSheet();
  const [step, setStep] = useState<Entry | "choose">("choose");
  const { titleRef, leadTo } = useStepLeads<Entry | "choose">({
    form: sheet,
    first: "choose",
    step,
    onStep: setStep,
  });
  const { held, everHeld, waitingDividends, unconfirmedSplits } = choices;
  const title = t({ en: "Record an entry", zh: "记一笔" });
  const all = [
    {
      entry: "dividend" as const,
      name: t({ en: "Record a dividend", zh: "录入股息" }),
      detail: t({
        en: "The broker paid one, and the to-do does not ask for it",
        zh: "券商已到账，但待办里没有提示",
      }),
      canRecord: everHeld.length > 0,
    },
    {
      entry: "split" as const,
      name: t({ en: "Record a split", zh: "录入拆股" }),
      detail: t({
        en: "One share became several, or several became one",
        zh: "一股变成几股，或几股并成一股",
      }),
      canRecord: held.length > 0,
    },
    {
      entry: "spinOff" as const,
      name: t({ en: "Record a spin-off", zh: "录入分拆上市" }),
      detail: t({
        en: "A company you hold gave out shares of a new one",
        zh: "持有的公司分出一家新公司，并发了它的股票",
      }),
      canRecord: held.length > 0,
    },
    {
      entry: "correction" as const,
      name: t({ en: "Correct a close", zh: "修正收盘价" }),
      detail: t({
        en: "The data source has a wrong price",
        zh: "数据源的价格有误",
      }),
      canRecord: symbols.length > 0,
    },
  ].filter(({ canRecord }) => canRecord);
  const detail = t({
    en: "Dividend, split, spin-off, wrong close",
    zh: "股息、拆股、分拆上市、修正收盘价",
  });
  if (all.length === 0) return null;
  const forms: Record<Entry, () => ReactNode> = {
    dividend: () => (
      <DividendForm
        dividend={{ symbol: everHeld[0].symbol, exDate: "", gross: 0, tax: 0 }}
        today={today}
        choose={{ stocks: everHeld, waiting: waitingDividends }}
        onClose={sheet.close}
      />
    ),
    split: () => (
      <OwnSplitForm
        held={held}
        unconfirmed={unconfirmedSplits}
        today={today}
        onClose={sheet.close}
      />
    ),
    spinOff: () => (
      <SpinOffForm held={held} today={today} onClose={sheet.close} />
    ),
    correction: () => (
      <CorrectionForm symbols={symbols} today={today} onSaved={sheet.close} />
    ),
  };
  return (
    <>
      <ListRow
        detail={detail}
        onClick={() => {
          setStep("choose");
          sheet.open();
        }}
      >
        <Text as="span" look="body" weight="semibold">
          {title}
        </Text>
      </ListRow>
      <FormSheet
        form={sheet}
        title={all.find(({ entry }) => entry === step)?.name ?? title}
        titleRef={titleRef}
        onBack={
          step === "choose"
            ? undefined
            : () => {
                setStep("choose");
              }
        }
      >
        {step === "choose" ? (
          <List form="plain">
            {all.map(({ entry, name, detail: when }) => (
              <ListRow key={entry} wrap detail={when} {...leadTo(entry)}>
                {name}
              </ListRow>
            ))}
          </List>
        ) : (
          forms[step]()
        )}
      </FormSheet>
    </>
  );
}
