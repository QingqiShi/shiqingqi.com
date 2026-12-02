"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Sheet } from "@tuja/ui/components/sheet";
import { useState } from "react";
import type { EntryEdit } from "../views/load-book-edits.ts";
import { DividendForm } from "./dividend-card.tsx";
import { FillSheet } from "./fill-sheet.tsx";
import { OwnSplitForm } from "./own-split-form.tsx";
import { SpinOffForm } from "./spin-off-form.tsx";
import { SplitForm } from "./split-card.tsx";

function EditSheet({
  edit,
  isOpen,
  onClose,
}: {
  edit: Exclude<EntryEdit, { kind: "fill" } | { kind: "lateFill" }>;
  isOpen: boolean;
  onClose: () => void;
}) {
  const closeLabel = t({ en: "Close", zh: "关闭" });
  switch (edit.kind) {
    case "dividend":
      return (
        <Sheet
          isOpen={isOpen}
          onClose={onClose}
          closeLabel={closeLabel}
          title={t({ en: "{symbol} dividend", zh: "{symbol} 股息" }).replace(
            "{symbol}",
            edit.dividend.symbol,
          )}
        >
          <DividendForm
            dividend={edit.dividend}
            today={edit.dividend.today}
            receivedOn={edit.dividend.receivedOn}
            onClose={onClose}
          />
        </Sheet>
      );
    case "split": {
      const { split } = edit;
      return (
        <Sheet
          isOpen={isOpen}
          onClose={onClose}
          closeLabel={closeLabel}
          title={(split.numerator < split.denominator
            ? t({ en: "{symbol} reverse split", zh: "{symbol} 合股" })
            : t({ en: "{symbol} split", zh: "{symbol} 拆股" })
          ).replace("{symbol}", split.symbol)}
        >
          <SplitForm
            split={split}
            unusual={false}
            answer={split.answer}
            onClose={onClose}
          />
        </Sheet>
      );
    }
    case "ownSplit":
      return (
        <Sheet
          isOpen={isOpen}
          onClose={onClose}
          closeLabel={closeLabel}
          title={(edit.split.numerator < edit.split.denominator
            ? t({ en: "{symbol} reverse split", zh: "{symbol} 合股" })
            : t({ en: "{symbol} split", zh: "{symbol} 拆股" })
          ).replace("{symbol}", edit.split.symbol)}
        >
          <OwnSplitForm edit={edit.split} onClose={onClose} />
        </Sheet>
      );
    case "spinOff":
      return (
        <Sheet
          isOpen={isOpen}
          onClose={onClose}
          closeLabel={closeLabel}
          title={t({ en: "Spin-off", zh: "分拆上市" })}
        >
          <SpinOffForm edit={edit.spinOff} onClose={onClose} />
        </Sheet>
      );
  }
}

/**
 * A quiet way for the owner to change an entry recorded on the site: a
 * button that opens the form of its kind with what was recorded. On an
 * expiry it opens the fill form of that order, for a fill made before the
 * end.
 */
export function EditButton({ edit }: { edit: EntryEdit }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => {
    setIsOpen(false);
  };
  return (
    <>
      <Button
        look="ghost"
        size="sm"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {edit.kind === "lateFill"
          ? t({ en: "Record a fill", zh: "录入成交" })
          : t({ en: "Edit", zh: "改" })}
      </Button>
      {edit.kind === "fill" ? (
        <FillSheet
          order={edit.fill.order}
          edit={{ fillId: edit.fill.fillId, fee: edit.fill.fee }}
          isOpen={isOpen}
          onClose={close}
        />
      ) : edit.kind === "lateFill" ? (
        <FillSheet order={edit.order} isOpen={isOpen} onClose={close} />
      ) : (
        <EditSheet edit={edit} isOpen={isOpen} onClose={close} />
      )}
    </>
  );
}
