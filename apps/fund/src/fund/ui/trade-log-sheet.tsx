"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { align } from "@tuja/ui/primitives/flex.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState, type ReactNode } from "react";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import type { TradeLogItem } from "../views/load-trade-log.ts";
import { displayDate } from "./display-date.ts";
import { EntryEditForm } from "./entry-edit-form.tsx";
import { FormSheet, type FormSheetState } from "./form-sheet.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { stockPagePath } from "./stock-page-path.ts";
import { TradeLogKindText } from "./trade-log-kind-text.tsx";
import { useStepLeads, type StepLead } from "./use-step-leads.ts";

/** The kinds whose details quote what the team wrote. */
const TEAM_KINDS = new Set<TradeLogItem["kind"]>([
  "buy",
  "sell",
  "cancel_order",
  "vetoed",
  "filled",
  "expired",
]);

/** The line in full, and the form that changes it, which stays mounted once the user has opened it. */
function Steps({
  entry,
  isEditing,
  editLead,
  hasStockLink,
  onClose,
}: {
  entry: TradeLogItem;
  isEditing: boolean;
  editLead: StepLead;
  hasStockLink: boolean;
  onClose: () => void;
}) {
  const locale = useLocale();
  const { edit } = entry;
  const [hasEdited, setHasEdited] = useState(false);
  if (isEditing && !hasEdited) setHasEdited(true);
  return (
    <>
      <div hidden={isEditing}>
        <div css={[stack.item, align.start]}>
          <Text as="p" look="bodySmall" tone="muted">
            {displayDate(entry.date, locale, "dayYear")}
            {" · "}
            <TradeLogKindText kind={entry.kind} />
          </Text>
          <Text as="p">{entry.summary}</Text>
          {entry.rationale.trim() === "" ? null : TEAM_KINDS.has(entry.kind) ? (
            <TeamMarkdown>{entry.rationale}</TeamMarkdown>
          ) : (
            <MarkdownText>{entry.rationale}</MarkdownText>
          )}
          <div css={cluster.item}>
            {edit === null ? null : (
              <Button look="outline" {...editLead}>
                {edit.kind === "lateFill"
                  ? t({ en: "Record a fill", zh: "录入成交" })
                  : t({ en: "Edit", zh: "修改" })}
              </Button>
            )}
            {hasStockLink && entry.symbol !== null ? (
              <Button
                look="outline"
                href={getLocalePath(stockPagePath(entry.symbol), locale)}
                onClick={onClose}
              >
                {t({ en: "Open {symbol}", zh: "查看 {symbol}" }).replace(
                  "{symbol}",
                  entry.symbol,
                )}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {edit !== null && hasEdited ? (
        <div hidden={!isEditing}>
          <EntryEditForm edit={edit} onClose={onClose} />
        </div>
      ) : null}
    </>
  );
}

/** The one sheet of the trade log: a line in full, and the form that changes it in its place, because a sheet cannot open inside a sheet. */
export function TradeLogSheet({
  form,
  entry,
  name,
  isEditing,
  onEditing,
  hasStockLink,
}: {
  form: FormSheetState;
  entry: TradeLogItem | null;
  name: ReactNode;
  isEditing: boolean;
  onEditing: (isEditing: boolean) => void;
  /** Whether a line on a stock links to the stock's page. */
  hasStockLink: boolean;
}) {
  const { titleRef, leadTo } = useStepLeads<"line" | "edit">({
    form,
    first: "line",
    step: isEditing ? "edit" : "line",
    onStep: (step) => {
      onEditing(step === "edit");
    },
  });
  return (
    <FormSheet
      form={form}
      title={name}
      titleRef={titleRef}
      onBack={
        isEditing
          ? () => {
              onEditing(false);
            }
          : undefined
      }
    >
      {entry === null ? null : (
        <Steps
          entry={entry}
          isEditing={isEditing}
          editLead={leadTo("edit")}
          hasStockLink={hasStockLink}
          onClose={form.close}
        />
      )}
    </FormSheet>
  );
}
