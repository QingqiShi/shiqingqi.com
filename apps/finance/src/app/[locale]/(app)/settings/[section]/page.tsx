import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SettingsSectionView } from "#src/finance/settings/settings-section-view.tsx";
import {
  isSettingsSection,
  RENAMED_SETTINGS_SECTIONS,
} from "#src/finance/settings/settings-sections.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Settings", zh: "设置" }) };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}) {
  const { locale, section } = await params;
  const renamed = RENAMED_SETTINGS_SECTIONS.get(section);
  if (renamed) {
    redirect(getLocalePath(`/settings/${renamed}`, validateLocale(locale)));
  }
  if (!isSettingsSection(section)) notFound();
  return <SettingsSectionView section={section} />;
}
