import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  InvestorNoteList,
  WriteNoteButton,
} from "#src/fund/ui/investor-note-list.tsx";
import { loadInvestorNotes } from "#src/fund/views/load-investor-notes.ts";
import { PageStack } from "#src/shell/page-stack.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Your notes", zh: "你的留言" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/manager/notes");
  const db = getFundDb();
  const [notes, former] = await Promise.all([
    loadInvestorNotes(db, { archived: false }),
    loadInvestorNotes(db, { archived: true }),
  ]);
  const title = t({ en: "Your notes", zh: "你的留言" });
  return (
    <PageStack label={title} css={pageColumn.settings}>
      <PageHeader title={title} actions={<WriteNoteButton />} />
      {notes.length === 0 ? (
        <Text as="p" tone="muted">
          {t({
            en: "You have not written to this team yet.",
            zh: "你还没有给这个团队留过言。",
          })}
        </Text>
      ) : (
        <InvestorNoteList
          notes={notes}
          undelivered={t({
            en: "Waits for the next session",
            zh: "等下次开工",
          })}
        />
      )}
      {former.length === 0 ? null : (
        <Section
          level={2}
          title={t({ en: "To the former team", zh: "写给前一个团队的" })}
          description={t({
            en: "The current manager does not see these.",
            zh: "现在的经理看不到这些。",
          })}
        >
          <InvestorNoteList
            notes={former}
            undelivered={t({
              en: "Never read: that team did not work again",
              zh: "没有读到：之后那个团队没有再开工",
            })}
          />
        </Section>
      )}
    </PageStack>
  );
}
