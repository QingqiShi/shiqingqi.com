"use client";

import type { EntryEdit } from "../views/load-book-edits.ts";
import { DividendForm } from "./dividend-form.tsx";
import { FillForm } from "./fill-form.tsx";
import { OwnSplitForm } from "./own-split-form.tsx";
import { SpinOffForm } from "./spin-off-form.tsx";
import { SplitForm } from "./split-form.tsx";

/**
 * The form that changes an entry that the user recorded, with the recorded
 * values. For an expired or cancelled order it is the order's fill form, so
 * that the user can record a fill made before the order ended.
 */
export function EntryEditForm({
  edit,
  onClose,
}: {
  edit: EntryEdit;
  onClose: () => void;
}) {
  switch (edit.kind) {
    case "fill":
      return (
        <FillForm
          order={edit.fill.order}
          edit={{ fillId: edit.fill.fillId, fee: edit.fill.fee }}
          onClose={onClose}
        />
      );
    case "lateFill":
      return <FillForm order={edit.order} onClose={onClose} />;
    case "dividend":
      return (
        <DividendForm
          dividend={edit.dividend}
          today={edit.dividend.today}
          receivedOn={edit.dividend.receivedOn}
          onClose={onClose}
        />
      );
    case "split":
      return (
        <SplitForm
          split={edit.split}
          unusual={false}
          answer={edit.split.answer}
          onClose={onClose}
        />
      );
    case "ownSplit":
      return <OwnSplitForm edit={edit.split} onClose={onClose} />;
    case "spinOff":
      return <SpinOffForm edit={edit.spinOff} onClose={onClose} />;
  }
}
