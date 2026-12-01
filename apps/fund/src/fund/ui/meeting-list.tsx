"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import type { MeetingListItem } from "../views/load-journal.ts";
import { displayDate } from "./display-date.ts";
import { MeetingStatusBadge } from "./meeting-status-badge.tsx";

/** The first line of a markdown text, without the marks of a heading, a list item or emphasis. */
function firstLine(markdown: string): string {
  const line =
    markdown
      .split("\n")
      .map((text) => text.trim())
      .find((text) => text !== "") ?? "";
  return line.replace(/^(#+|[-*+]|\d+\.)\s+/, "").replaceAll(/[*_`]/g, "");
}

function MeetingRow({ meeting }: { meeting: MeetingListItem }) {
  const locale = useLocale();
  const orders =
    meeting.orders === 0
      ? t({ en: "No orders", zh: "没有订单" })
      : t({ en: "{n} orders", zh: "{n} 笔订单" }).replace(
          "{n}",
          String(meeting.orders),
        );
  return (
    <ListRow
      href={getLocalePath(`/journal/${meeting.id}`, locale)}
      linkComponent={TabViewLink}
      detail={meeting.minutes === null ? orders : firstLine(meeting.minutes)}
      trailing={<MeetingStatusBadge status={meeting.status} />}
    >
      {displayDate(meeting.date, locale, "dayYear")}
    </ListRow>
  );
}

/** The meetings, each a link to its minutes and record. */
export function MeetingList({
  meetings,
}: {
  meetings: readonly MeetingListItem[];
}) {
  return (
    <List>
      {meetings.map((meeting) => (
        <MeetingRow key={meeting.id} meeting={meeting} />
      ))}
    </List>
  );
}
