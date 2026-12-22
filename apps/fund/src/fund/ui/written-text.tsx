"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { SureText } from "./sure-text.tsx";

/** When the manager wrote a text, and how sure it is of it. */
export function WrittenText({
  writtenAt,
  confidence,
}: {
  /** An ISO instant. */
  writtenAt: string;
  /** From 0 to 1; null when the text gives none. */
  confidence: number | null;
}) {
  const locale = useLocale();
  const written = t({ en: "Written {date}", zh: "{date}写" }).replace(
    "{date}",
    displayDate(marketToday(new Date(writtenAt)), locale, "dayYear"),
  );
  return (
    <>
      {written}
      {confidence === null ? null : (
        <>
          {" · "}
          <SureText confidence={confidence} />
        </>
      )}
    </>
  );
}
