"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import type { EntryEdit } from "../views/load-book-edits.ts";
import { DividendForm, useDividendTitle } from "./dividend-form.tsx";
import { FillSheet } from "./fill-sheet.tsx";
import { FormSheet, useFormSheet, type FormSheetState } from "./form-sheet.tsx";
import { OwnSplitForm } from "./own-split-form.tsx";
import { SpinOffForm } from "./spin-off-form.tsx";
import { SplitForm, useSplitTitle } from "./split-form.tsx";

function EditSheet({
  edit,
  form,
}: {
  edit: Exclude<EntryEdit, { kind: "fill" } | { kind: "lateFill" }>;
  form: FormSheetState;
}) {
  const dividendTitle = useDividendTitle();
  const splitTitle = useSplitTitle();
  switch (edit.kind) {
    case "dividend":
      return (
        <FormSheet form={form} title={dividendTitle(edit.dividend)}>
          <DividendForm
            dividend={edit.dividend}
            today={edit.dividend.today}
            receivedOn={edit.dividend.receivedOn}
            onClose={form.close}
          />
        </FormSheet>
      );
    case "split": {
      const { split } = edit;
      return (
        <FormSheet form={form} title={splitTitle(split)}>
          <SplitForm
            split={split}
            unusual={false}
            answer={split.answer}
            onClose={form.close}
          />
        </FormSheet>
      );
    }
    case "ownSplit":
      return (
        <FormSheet form={form} title={splitTitle(edit.split)}>
          <OwnSplitForm edit={edit.split} onClose={form.close} />
        </FormSheet>
      );
    case "spinOff":
      return (
        <FormSheet form={form} title={t({ en: "Spin-off", zh: "分拆上市" })}>
          <SpinOffForm edit={edit.spinOff} onClose={form.close} />
        </FormSheet>
      );
  }
}

/**
 * A button for the user to change an entry recorded on the site. It opens the
 * form for that kind of entry, with the recorded values. For an expired or
 * cancelled order it opens the order's fill form, so that the user can record
 * a fill made before the order ended.
 */
export function EditButton({ edit }: { edit: EntryEdit }) {
  const form = useFormSheet();
  return (
    <>
      <Button look="ghost" size="sm" onClick={form.open}>
        {edit.kind === "lateFill"
          ? t({ en: "Record a fill", zh: "录入成交" })
          : t({ en: "Edit", zh: "改" })}
      </Button>
      {edit.kind === "fill" ? (
        <FillSheet
          order={edit.fill.order}
          edit={{ fillId: edit.fill.fillId, fee: edit.fill.fee }}
          form={form}
        />
      ) : edit.kind === "lateFill" ? (
        <FillSheet order={edit.order} form={form} />
      ) : (
        <EditSheet edit={edit} form={form} />
      )}
    </>
  );
}
