"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { TeamText } from "#src/translation/team-text.tsx";
import type { ViewView } from "../views/load-views-page.ts";
import { marketToday } from "../views/market-today.ts";
import { OutcomeBadge } from "./case-facts-line.tsx";
import { displayDate } from "./display-date.ts";
import { ViewTitle } from "./view-title.tsx";

/** The views the portfolio manager dropped, each with why and when. */
export function DroppedViews({ views }: { views: readonly ViewView[] }) {
  const locale = useLocale();
  const droppedOn = t({ en: "Dropped {date}", zh: "{date}放弃" });
  return (
    <Section
      level={2}
      look="heading"
      title={t({ en: "Views dropped", zh: "已放弃的判断" })}
      description={t({
        en: "Views the portfolio manager no longer holds, and why.",
        zh: "基金经理不再坚持的判断，以及原因。",
      })}
    >
      <List>
        {views.map((view) => (
          <ListRow
            key={view.id}
            wrap
            detail={
              view.dropReason === null ? null : (
                <TeamText>{view.dropReason}</TeamText>
              )
            }
            extra={droppedOn.replace(
              "{date}",
              displayDate(
                marketToday(new Date(view.writtenAt)),
                locale,
                "dayYear",
              ),
            )}
            trailing={<OutcomeBadge outcome={view.outcome} />}
          >
            <ViewTitle name={view.name} title={view.title} />
          </ListRow>
        ))}
      </List>
    </Section>
  );
}
