import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { Metadata } from "next";
import { BASE_URL } from "#src/base-url.ts";

/** The pages that search engines may index: the landing page, and the terms and privacy page. */
export const PUBLIC_PATHS = ["/", "/terms"] as const;

/**
 * The metadata of a public page. The locale layout blocks search engines
 * on every other page, so this lets them in. It also gives the page's
 * canonical URL and its URL in each language.
 */
export function publicPageMetadata(
  path: (typeof PUBLIC_PATHS)[number],
  locale: SupportedLocale,
): Metadata {
  const url = (pageLocale: SupportedLocale) =>
    new URL(getLocalePath(path, pageLocale), BASE_URL).toString();
  return {
    robots: { index: true, follow: true },
    alternates: {
      canonical: url(locale),
      languages: { en: url("en"), zh: url("zh"), "x-default": url("en") },
    },
  };
}
