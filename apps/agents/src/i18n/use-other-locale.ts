import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { setLocaleCookie } from "@tuja/i18n/set-locale-cookie";
import type { SupportedLocale } from "@tuja/i18n/types";
import { useLocale } from "@tuja/i18n/use-locale";

const languageNames: Record<SupportedLocale, string> = {
  en: "English",
  zh: "中文",
};

/** The language that the page does not show, and the way to switch to it. */
export function useOtherLocale() {
  const locale: SupportedLocale = useLocale() === "en" ? "zh" : "en";

  function switchLocale() {
    const { pathname, search, hash } = window.location;
    setLocaleCookie(locale);
    window.location.assign(
      `${getLocalePath(pathname, locale)}${search}${hash}`,
    );
  }

  return { locale, name: languageNames[locale], switchLocale };
}
