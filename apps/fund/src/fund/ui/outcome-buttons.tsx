"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OutcomeOrder } from "../views/load-desk.ts";
import { FillSheet } from "./fill-sheet.tsx";
import { useRefusalText } from "./use-refusal-text.ts";

/** The owner's two answers about an open order: it filled (a sheet for the fill) or it did not. */
export function OutcomeButtons({ order }: { order: OutcomeOrder }) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { noFillThrough } = order;
  return (
    <div css={stack.item}>
      <div css={cluster.tight}>
        <Button
          look="primary"
          icon={<CheckIcon weight="bold" />}
          disabled={saving}
          onClick={() => {
            setSheetOpen(true);
          }}
        >
          {t({ en: "Filled", zh: "已成交" })}
        </Button>
        <Button
          look="outline"
          icon={<XIcon weight="bold" />}
          loading={saving}
          disabled={noFillThrough === null}
          onClick={() => {
            if (noFillThrough === null) return;
            setSaving(true);
            setError(null);
            postJson(`/api/orders/${order.id}/no-fill`, {
              through: noFillThrough,
            })
              .then(() => {
                setSaving(false);
                router.refresh();
              })
              .catch((cause: unknown) => {
                setError(refusalText(cause));
                setSaving(false);
              });
          }}
        >
          {t({ en: "Not filled", zh: "未成交" })}
        </Button>
      </div>
      {error === null ? null : <Callout intent="destructive">{error}</Callout>}
      <FillSheet
        order={order}
        isOpen={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
        }}
      />
    </div>
  );
}
