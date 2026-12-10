import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";

/** The URL segment of the New trip page, under the trips. */
export const NEW_TRIP_SEGMENT = "new";

/** The path of the New trip page, in the user's language. */
export function useNewTripHref(): string {
  return getLocalePath(`/${NEW_TRIP_SEGMENT}`, useLocale());
}
