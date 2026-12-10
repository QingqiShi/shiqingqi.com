import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { FixedContainerContent } from "@tuja/ui/components/fixed-container-content";
import { HeaderFooterLayout } from "@tuja/ui/components/header-footer-layout";
import type { ReactNode } from "react";
import { ThemeSwitch } from "#src/theme/theme-switch.tsx";
import { BackButton } from "./back-button.tsx";
import { LocaleSelector } from "./locale-selector.tsx";

interface SiteHeaderFooterLayoutProps {
  locale: SupportedLocale;
  /** Full-bleed decoration behind the content (gradients, glows). */
  background?: ReactNode;
  /** Footer element at the bottom of the page, in the page column. */
  footer?: ReactNode;
  /** Sets the content in the page column. */
  pageColumn?: boolean;
  as?: "main" | "div";
  children: ReactNode;
}

/**
 * `HeaderFooterLayout` set up for this site. It puts the back, theme and
 * language controls in the two header groups, so every page with a header and
 * footer gets the same controls from one place. It passes the background,
 * footer and content-width props through. The back button and the theme
 * switch sit in `FixedContainerContent`, which gives them their own
 * compositing layer, so that they do not flash during view transitions, as the
 * other fixed controls do not.
 */
export function SiteHeaderFooterLayout({
  locale,
  background,
  footer,
  pageColumn,
  as,
  children,
}: SiteHeaderFooterLayoutProps) {
  return (
    <HeaderFooterLayout
      as={as}
      background={background}
      footer={footer}
      pageColumn={pageColumn}
      headerStart={
        <FixedContainerContent>
          <BackButton locale={locale} label={t({ en: "Back", zh: "返回" })} />
        </FixedContainerContent>
      }
      headerEnd={
        <>
          <FixedContainerContent>
            <ThemeSwitch
              labels={[
                t({ en: "Switch to light theme", zh: "切换至浅色模式" }),
                t({ en: "Switch to dark theme", zh: "切换至深色模式" }),
              ]}
            />
          </FixedContainerContent>
          <LocaleSelector
            ariaLabel={t({ en: "Select a language", zh: "选择语言" })}
            locale={locale}
          />
        </>
      }
    >
      {children}
    </HeaderFooterLayout>
  );
}
