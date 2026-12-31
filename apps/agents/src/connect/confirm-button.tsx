"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import { Button } from "@tuja/ui/components/button";
import { useState } from "react";

/** A button for what can stop a running app. The first press asks, and the second one does it. */
export function ConfirmButton({
  label,
  confirmLabel,
  isBusy,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  isBusy: boolean;
  onConfirm: () => void;
}) {
  const [isAsking, setIsAsking] = useState(false);
  return (
    <Button
      size="sm"
      look={isAsking ? "primary" : "ghost"}
      intent={isAsking ? "destructive" : undefined}
      icon={<TrashIcon weight="bold" />}
      loading={isBusy}
      onBlur={() => {
        setIsAsking(false);
      }}
      onClick={() => {
        if (isAsking) onConfirm();
        else setIsAsking(true);
      }}
    >
      {isAsking ? confirmLabel : label}
    </Button>
  );
}
