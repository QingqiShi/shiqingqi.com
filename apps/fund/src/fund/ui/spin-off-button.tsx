"use client";

import { GitForkIcon } from "@phosphor-icons/react/dist/ssr/GitFork";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Sheet } from "@tuja/ui/components/sheet";
import { useState } from "react";
import { SpinOffForm } from "./spin-off-form.tsx";

/**
 * Opens the form for a spin-off that the market data does not report as a
 * split, so that no card on the Desk asks the user about it.
 */
export function SpinOffButton({
  held,
  today,
}: {
  held: readonly { symbol: string; name: string }[];
  today: string;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const close = () => {
    setSheetOpen(false);
  };
  return (
    <>
      <Button
        look="ghost"
        size="sm"
        icon={<GitForkIcon weight="bold" />}
        onClick={() => {
          setSheetOpen(true);
        }}
      >
        {t({ en: "Record a spin-off", zh: "录入分拆上市" })}
      </Button>
      <Sheet
        isOpen={sheetOpen}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={t({ en: "Record a spin-off", zh: "录入分拆上市" })}
      >
        <SpinOffForm held={held} today={today} onClose={close} />
      </Sheet>
    </>
  );
}
