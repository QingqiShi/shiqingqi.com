"use client";

import type { Icon } from "@phosphor-icons/react";
import { DeviceMobileIcon } from "@phosphor-icons/react/dist/ssr/DeviceMobile";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { NewspaperIcon } from "@phosphor-icons/react/dist/ssr/Newspaper";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/ssr/SlidersHorizontal";
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr/Sparkle";
import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { SplitViewLink } from "@tuja/ui/components/navigation-split-view";
import { StatusDot } from "@tuja/ui/components/status-dot";
import {
  SETTINGS_SECTIONS,
  type SettingsSection,
} from "./settings-sections.ts";

const ICONS: Record<SettingsSection, Icon> = {
  report: NewspaperIcon,
  organise: SparkleIcon,
  "mail-accounts": EnvelopeSimpleIcon,
  capture: DeviceMobileIcon,
  preferences: SlidersHorizontalIcon,
  account: UserCircleIcon,
};

export function useSettingsSectionLabels(): Record<SettingsSection, string> {
  return {
    report: t({ en: "Report and notifications", zh: "晨报与通知" }),
    organise: t({ en: "Organise", zh: "整理" }),
    "mail-accounts": t({ en: "Mail accounts", zh: "邮箱账户" }),
    capture: t({ en: "Add from your phone", zh: "从手机添加" }),
    preferences: t({ en: "Preferences", zh: "偏好设置" }),
    account: t({ en: "Account", zh: "账号" }),
  };
}

/** The Settings sections, each a row that opens its section over the menu. */
export function SettingsMenu({
  mailAccountNeedsYou,
}: {
  /** A mail account must be connected again: the Mail accounts row says so. */
  mailAccountNeedsYou: boolean;
}) {
  const locale = useLocale();
  const labels = useSettingsSectionLabels();
  const reconnectNote = t({
    en: "(needs connecting again)",
    zh: "（需要重新连接）",
  });

  return (
    <nav aria-label={t({ en: "Settings", zh: "设置" })}>
      <List>
        {SETTINGS_SECTIONS.map((section) => {
          const SectionIcon = ICONS[section];
          return (
            <ListRow
              key={section}
              href={getLocalePath(`/settings/${section}`, locale)}
              linkComponent={SplitViewLink}
              leading={<SectionIcon weight="bold" aria-hidden />}
              trailing={
                section === "mail-accounts" && mailAccountNeedsYou ? (
                  <StatusDot intent="warning" label={reconnectNote} />
                ) : null
              }
            >
              {labels[section]}
            </ListRow>
          );
        })}
      </List>
    </nav>
  );
}
