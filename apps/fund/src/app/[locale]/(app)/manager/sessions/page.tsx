import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { SessionListPage } from "#src/fund/ui/session-list-page.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Every session", zh: "全部工作记录" }) };
}

interface Props extends PageProps {
  searchParams: Promise<{ show?: string | string[] }>;
}

export default async function Page({ params, searchParams }: Props) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/manager/sessions");
  return (
    <SessionListPage
      locale={locale}
      title={t({ en: "Every session", zh: "全部工作记录" })}
      empty={t({
        en: "The team has not worked yet.",
        zh: "团队还没有开过工。",
      })}
      archived={false}
      show={(await searchParams).show}
    />
  );
}
