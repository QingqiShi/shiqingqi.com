"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import type { TradeLogItem } from "../views/load-journal.ts";
import { displayDate } from "./display-date.ts";
import { EditButton } from "./edit-button.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { NoteRow } from "./note-row.tsx";
import { TradeLogKindBadge } from "./trade-log-kind-badge.tsx";

/** The kinds whose details quote what the team wrote. */
const TEAM_KINDS = new Set<TradeLogItem["kind"]>([
  "buy",
  "sell",
  "cancel_order",
  "vetoed",
  "filled",
  "expired",
]);

/** A note the user left on an order, with the order it is on under Details. */
function OrderNoteRow({ entry }: { entry: TradeLogItem }) {
  const locale = useLocale();
  return (
    <NoteRow
      body={entry.summary}
      summary={t({ en: "Details", zh: "详情" })}
      detail={displayDate(entry.date, locale, "dayYear")}
      trailing={<TradeLogKindBadge kind={entry.kind} />}
      more={
        <Text as="p" look="caption" tone="muted" measure="none">
          {entry.rationale}
        </Text>
      }
    />
  );
}

function TradeLogRow({ entry }: { entry: TradeLogItem }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      detail={displayDate(entry.date, locale, "dayYear")}
      trailing={<TradeLogKindBadge kind={entry.kind} />}
      actions={
        entry.edit === null ? undefined : <EditButton edit={entry.edit} />
      }
      below={
        entry.rationale.trim() === "" ? undefined : (
          <Disclosure summary={t({ en: "Details", zh: "详情" })}>
            {TEAM_KINDS.has(entry.kind) ? (
              <TeamMarkdown>{entry.rationale}</TeamMarkdown>
            ) : (
              <MarkdownText>{entry.rationale}</MarkdownText>
            )}
          </Disclosure>
        )
      }
    >
      {entry.summary}
    </ListRow>
  );
}

/** One row for each decision about an order, and for each event that happened to an order or a holding. */
export function TradeLogList({
  entries,
}: {
  entries: readonly TradeLogItem[];
}) {
  return (
    <List>
      {entries.map((entry) =>
        entry.kind === "note" ? (
          <OrderNoteRow key={entry.id} entry={entry} />
        ) : (
          <TradeLogRow key={entry.id} entry={entry} />
        ),
      )}
    </List>
  );
}
