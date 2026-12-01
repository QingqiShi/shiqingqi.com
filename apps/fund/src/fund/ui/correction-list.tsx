"use client";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowCounterClockwise";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { JsonValue } from "../corrections/correction-fields.ts";
import { formatPrice } from "../orders/format-price.ts";
import type { DataCorrection } from "../types.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { displayDate } from "./display-date.ts";
import { useRefusalText } from "./use-refusal-text.ts";
import { useSeatName } from "./use-seat-name.ts";

export interface CorrectionItem {
  id: string;
  kind: DataCorrection["kind"];
  symbol: string;
  date: string;
  field: string;
  raw: JsonValue;
  corrected: JsonValue;
  basis: string;
  author: string;
  /** `YYYY-MM-DD` in New York; null when the owner has not revoked it. */
  revokedOn: string | null;
  /** A newer correction of the same value is in force instead. */
  replaced: boolean;
  revokeNote: string | null;
}

const PRICE_FIELDS = new Set(["open", "high", "low", "close", "adjClose"]);

function valueText(
  field: string,
  kind: CorrectionItem["kind"],
  value: JsonValue,
) {
  if (typeof value === "number") {
    if (
      PRICE_FIELDS.has(field) ||
      (kind === "dividend" && field === "amount")
    ) {
      return formatPrice(value);
    }
    return value.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }
  if (typeof value === "string") return value;
  const text = JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

/** What a correction changes, such as "Close · 20 Nov". */
function useTargetText() {
  const fieldNames: Record<string, string> = {
    open: t({ en: "Open", zh: "开盘价" }),
    high: t({ en: "High", zh: "最高价" }),
    low: t({ en: "Low", zh: "最低价" }),
    close: t({ en: "Close", zh: "收盘价" }),
    adjClose: t({ en: "Adjusted close", zh: "复权收盘价" }),
    volume: t({ en: "Volume", zh: "成交量" }),
    numerator: t({ en: "Split: new shares", zh: "拆股：新股数" }),
    denominator: t({ en: "Split: old shares", zh: "拆股：旧股数" }),
  };
  const dividendAmount = t({ en: "Dividend per share", zh: "每股股息" });
  return (item: CorrectionItem) => {
    if (item.kind === "dividend") return dividendAmount;
    return fieldNames[item.field] ?? item.field;
  };
}

function RevokeSheet({
  item,
  isOpen,
  onClose,
}: {
  item: CorrectionItem;
  isOpen: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const refusalText = useRefusalText();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t({ en: "Close", zh: "关闭" })}
      title={t({ en: "Revoke this correction?", zh: "撤销这条更正？" })}
    >
      <form
        css={stack.group}
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          setError(null);
          postJson(`/api/corrections/${item.id}/revoke`, { note })
            .then(() => {
              onClose();
              router.refresh();
            })
            .catch((cause: unknown) => {
              setError(refusalText(cause));
              setSaving(false);
            });
        }}
      >
        <Text as="p" look="bodySmall" tone="muted">
          {t({
            en: "Every page and the team then use the source's value again, at once. The team can correct it again with a new basis.",
            zh: "撤销后，所有页面和团队会立即重新使用数据源的原值。团队可以凭新的依据再次更正。",
          })}
        </Text>
        <Textarea
          label={t({ en: "Why (optional)", zh: "原因（可选）" })}
          description={t({
            en: "The team reads it in the trade log.",
            zh: "团队会在交易记录里看到。",
          })}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        {error === null ? null : (
          <Callout intent="destructive">{error}</Callout>
        )}
        <FormFooter>
          <Button look="ghost" type="button" onClick={onClose}>
            {t({ en: "Keep it", zh: "保留" })}
          </Button>
          <Button
            look="primary"
            intent="destructive"
            type="submit"
            loading={saving}
          >
            {t({ en: "Revoke", zh: "撤销" })}
          </Button>
        </FormFooter>
      </form>
    </Sheet>
  );
}

function CorrectionRow({
  item,
  seatNames,
  revocable,
}: {
  item: CorrectionItem;
  seatNames: SeatNames;
  revocable: boolean;
}) {
  const locale = useLocale();
  const seatName = useSeatName(seatNames);
  const targetText = useTargetText();
  const [sheetOpen, setSheetOpen] = useState(false);
  const raw =
    item.raw === null
      ? t({
          en: "none (the source has no such row)",
          zh: "无（数据源没有这一行）",
        })
      : valueText(item.field, item.kind, item.raw);
  const corrected =
    item.corrected === null
      ? t({ en: "none", zh: "无" })
      : valueText(item.field, item.kind, item.corrected);
  const canRevoke = revocable && item.revokedOn === null && !item.replaced;
  return (
    <ListRow
      wrap
      detail={t({
        en: "Source {raw} → corrected {corrected}",
        zh: "原值 {raw} → 更正为 {corrected}",
      })
        .replace("{raw}", raw)
        .replace("{corrected}", corrected)}
      trailing={
        item.revokedOn !== null ? (
          <Badge size="sm" intent="neutral">
            {t({ en: "Revoked", zh: "已撤销" })}
          </Badge>
        ) : item.replaced ? (
          <Badge size="sm" intent="neutral">
            {t({ en: "Replaced", zh: "已被新更正取代" })}
          </Badge>
        ) : (
          <Badge size="sm" intent="info">
            {t({ en: "In force", zh: "生效中" })}
          </Badge>
        )
      }
      extra={
        <>
          <Text as="span" look="caption" verbatim>
            {t({ en: "Basis: {basis}", zh: "依据：{basis}" }).replace(
              "{basis}",
              item.basis,
            )}
          </Text>
          <Text as="span" look="caption" tone="muted">
            {t({ en: "By {author}", zh: "更正人：{author}" }).replace(
              "{author}",
              seatName(item.author),
            )}
          </Text>
          {item.revokedOn === null ? null : (
            <Text as="span" look="caption" tone="muted" verbatim>
              {(item.revokeNote === null
                ? t({ en: "Revoked on {date}", zh: "{date} 撤销" })
                : t({
                    en: "Revoked on {date}: {note}",
                    zh: "{date} 撤销：{note}",
                  })
              )
                .replace(
                  "{date}",
                  displayDate(item.revokedOn, locale, "dayYear"),
                )
                .replace("{note}", item.revokeNote ?? "")}
            </Text>
          )}
        </>
      }
      below={
        canRevoke ? (
          <>
            <Button
              size="sm"
              look="outline"
              icon={<ArrowCounterClockwiseIcon weight="bold" />}
              onClick={() => {
                setSheetOpen(true);
              }}
            >
              {t({ en: "Revoke", zh: "撤销" })}
            </Button>
            <RevokeSheet
              item={item}
              isOpen={sheetOpen}
              onClose={() => {
                setSheetOpen(false);
              }}
            />
          </>
        ) : undefined
      }
    >
      {`${item.symbol} · ${targetText(item)} · ${displayDate(item.date, locale, "dayYear")}`}
    </ListRow>
  );
}

/** Corrections of market data by the team: what changed, the basis, who, and whether it is still in force. */
export function CorrectionList({
  items,
  seatNames,
  revocable,
}: {
  items: readonly CorrectionItem[];
  seatNames: SeatNames;
  /** Shows a Revoke button on each correction in force. */
  revocable: boolean;
}) {
  return (
    <List>
      {items.map((item) => (
        <CorrectionRow
          key={item.id}
          item={item}
          seatNames={seatNames}
          revocable={revocable}
        />
      ))}
    </List>
  );
}
