import { setLocale } from "@tuja/i18n/server-locale";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { ReactNode } from "react";

/** The signed-in pages. Each page checks the session itself with `requirePageSession`, because a layout does not render again when the visitor moves between its pages. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // A layout can render before the root layout sets the locale, so it sets it too.
  setLocale(validateLocale((await params).locale));
  return children;
}
