import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { SessionListPage } from "#src/fund/ui/session-list-page.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "The former team", zh: "前一个团队" }) };
}

interface Props extends PageProps {
  searchParams: Promise<{ show?: string | string[] }>;
}

export default async function Page({ params, searchParams }: Props) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/manager/former");
  return (
    <SessionListPage
      locale={locale}
      title={t({ en: "The former team", zh: "前一个团队" })}
      empty={t({
        en: "The former team held no session.",
        zh: "前一个团队没有开过工。",
      })}
      archived={true}
      show={(await searchParams).show}
    />
  );
}
