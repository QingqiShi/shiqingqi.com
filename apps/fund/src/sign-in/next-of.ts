import { safeNextPath } from "@tuja/server-auth/sign-in-path";

/** The path in the `next` search parameter, without a locale. When the parameter is missing or unsafe, the Fund page at `/`. */
export function nextOf(requested: string | string[] | undefined): string {
  return safeNextPath(typeof requested === "string" ? requested : null);
}
