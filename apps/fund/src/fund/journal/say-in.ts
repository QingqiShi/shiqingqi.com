/** The language of the lines the platform writes into the trade log. */
export type ReportLanguage = "zh" | "en";

/** `FUND_REPORT_LANGUAGE`: "zh" for Chinese, anything else for English. */
export function reportLanguageFromEnv(
  value: string | undefined,
): ReportLanguage {
  return value === "zh" ? "zh" : "en";
}

export type Say = (en: string, zh: string) => string;

export function sayIn(language: ReportLanguage): Say {
  return (en, zh) => (language === "zh" ? zh : en);
}
