"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { Fragment, type ReactNode } from "react";
import type { DiaryDay } from "../views/diary-days.ts";
import type { InvestorNoteView } from "../views/load-investor-notes.ts";
import type { SessionSummaryItem } from "../views/load-session-list.ts";
import { dateParts } from "./display-date.ts";
import { NoteBubble } from "./note-bubble.tsx";
import { PathRow } from "./path-row.tsx";
import {
  SessionClosingText,
  type ClosingOpening,
} from "./session-closing-text.tsx";
import { sessionPagePath } from "./session-page-path.ts";
import { TeamSessionStatusBadge } from "./team-session-status-badge.tsx";
import { useOrdersText } from "./use-orders-text.ts";

type Session = Omit<SessionSummaryItem, "closing"> & {
  closing: ClosingOpening;
};

const styles = stylex.create({
  block: {
    display: "grid",
    gridTemplateColumns: "2.75rem minmax(0, 1fr)",
    columnGap: rhythm.item,
  },
  // Level with the first line of a `ListRow` beside it.
  date: { paddingBlockStart: space._1 },
  notes: { alignItems: "flex-end", paddingBlock: space._1 },
});

/** The day of a block, as in the margin of a diary. */
function DayMark({ date }: { date: string }) {
  const { day, weekday } = dateParts(date, useLocale());
  return (
    <time dateTime={date} css={[stack.tight, styles.date]}>
      <span css={[typeRole.subDisplay, typeModifier.numeric]}>{day}</span>
      <Text as="span" look="caption" tone="muted">
        {weekday}
      </Text>
    </time>
  );
}

function Block({ date, children }: { date?: string; children: ReactNode }) {
  return (
    <div css={styles.block}>
      {date === undefined ? <span /> : <DayMark date={date} />}
      <div>{children}</div>
    </div>
  );
}

function Notes({
  notes,
  state,
}: {
  notes: readonly InvestorNoteView[];
  state: string;
}) {
  return (
    <div css={[stack.tight, styles.notes]}>
      {notes.map((note) => (
        <NoteBubble key={note.id} state={state}>
          {note.body}
        </NoteBubble>
      ))}
    </div>
  );
}

function SessionEntry({
  session,
  children,
}: {
  session: Session;
  /** What stands under the entry. */
  children: ReactNode;
}) {
  const ordersText = useOrdersText();
  return (
    <PathRow
      path={sessionPagePath(session.id)}
      caret={false}
      detail={session.orders === 0 ? undefined : ordersText(session.orders)}
      below={children}
    >
      {session.status !== "closed" ? (
        <TeamSessionStatusBadge status={session.status} />
      ) : session.closing === null ? (
        <Text as="span" tone="muted">
          {t({ en: "No summary", zh: "没有留下小结" })}
        </Text>
      ) : (
        <Text as="span" lines={4}>
          <SessionClosingText closing={session.closing} />
        </Text>
      )}
    </PathRow>
  );
}

/**
 * What the manager did before, one block a day, with the notes that the user
 * left it: the ones that wait for the next session on top, each other one
 * with the session that read it.
 */
export function SessionDiary({
  days,
  waiting,
}: {
  days: readonly DiaryDay<Session>[];
  waiting: readonly InvestorNoteView[];
}) {
  const locale = useLocale();
  const waits = t({
    en: "Your note, read at the next session",
    zh: "你的留言，等下次开工时读",
  });
  const read = t({ en: "Your note, read", zh: "你的留言，已读到" });
  return (
    <Section level={2} look="heading" title={t({ en: "Earlier", zh: "之前" })}>
      <div css={stack.tight}>
        {waiting.length === 0 ? null : (
          <Block>
            <Notes notes={waiting} state={waits} />
          </Block>
        )}
        {days.map(({ date, startsMonth, entries }) => (
          <Fragment key={date}>
            {startsMonth ? (
              <Heading level={3} look="h4">
                {dateParts(date, locale).month}
              </Heading>
            ) : null}
            <Block date={date}>
              {entries.map(({ session, notes }) =>
                session === null ? (
                  <Notes key="told" notes={notes} state={read} />
                ) : (
                  <List key={session.id} form="plain">
                    <SessionEntry session={session}>
                      {notes.length === 0 ? null : (
                        <Notes notes={notes} state={read} />
                      )}
                    </SessionEntry>
                  </List>
                ),
              )}
            </Block>
          </Fragment>
        ))}
      </div>
    </Section>
  );
}
