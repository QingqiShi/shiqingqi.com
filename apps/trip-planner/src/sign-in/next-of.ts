import { safeNextPath } from "@tuja/server-auth/sign-in-path";

/** The path that the `next` search parameter asks to go to, without a locale, or `/` (the trips) when there is none. */
export function nextOf(requested: string | string[] | undefined): string {
  return safeNextPath(typeof requested === "string" ? requested : null);
}
