import type { SupportedLocale } from "@tuja/i18n/types";
import { headers } from "next/headers";
import { cache } from "react";
import "server-only";
import { makeDateLocale } from "./make-date-locale.ts";
import { regionalEnglishOf, resolveDateLocale } from "./resolve-date-locale.ts";
import type { DateLocale } from "./write-date.ts";

/** How dates and times are written in answer to this request. */
export const getDateLocale = cache(
  async (locale: SupportedLocale): Promise<DateLocale> =>
    makeDateLocale(
      resolveDateLocale(
        locale,
        regionalEnglishOf((await headers()).get("accept-language")),
      ),
    ),
);
