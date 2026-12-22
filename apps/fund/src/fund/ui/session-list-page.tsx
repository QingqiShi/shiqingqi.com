import type { SupportedLocale } from "@tuja/i18n/types";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadOpenings } from "../views/load-openings.ts";
import { loadSessionList } from "../views/load-session-list.ts";
import { nextShownCount, shownCount } from "../views/shown-count.ts";
import { SessionRows } from "./session-rows.tsx";
import { ShowOlderButton } from "./show-older-button.tsx";

/** The page of every session of the current team, or of the former one. */
export async function SessionListPage({
  locale,
  title,
  empty,
  archived,
  show,
}: {
  locale: SupportedLocale;
  title: string;
  /** What the page says when there is no session. */
  empty: string;
  archived: boolean;
  /** The page's `show` parameter. */
  show: string | string[] | undefined;
}) {
  const shown = shownCount(show);
  const { sessions, hasMore } = await loadSessionList(getFundDb(), {
    archived,
    limit: shown,
  });
  const { openingOf } = await loadOpenings(locale, {
    opened: sessions.flatMap(({ minutes }) =>
      minutes === null ? [] : [minutes],
    ),
  });
  return (
    <PageStack label={title} css={pageColumn.settings}>
      <PageHeader title={title} />
      {sessions.length === 0 ? (
        <Text as="p" tone="muted">
          {empty}
        </Text>
      ) : (
        <SessionRows
          sessions={sessions.map((session) => ({
            ...session,
            minutes:
              session.minutes === null ? null : openingOf(session.minutes),
          }))}
        />
      )}
      {hasMore ? <ShowOlderButton show={nextShownCount(shown)} /> : null}
    </PageStack>
  );
}
