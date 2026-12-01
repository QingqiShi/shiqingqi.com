import { execFileSync } from "node:child_process";
import { APP_DIR } from "#src/research/research-dir.ts";
import { appEnv, localBaseUrl } from "../platform-client.ts";

/**
 * What the owner does on the site, for the canned days: signs in to the
 * local site of `pnpm dev` (`pnpm fund:session`) and posts to the site's
 * own routes, with the page `from` as the Referer. It never prints the
 * cookie.
 */
export function ownerPosts(): (
  route: string,
  body: object,
  from: string,
) => Promise<void> {
  if (appEnv().FUND_DATABASE_URL !== undefined) {
    throw new Error(
      "FUND_DATABASE_URL is set: the canned owner signs in to the local fund of `pnpm dev` only.",
    );
  }
  let cookie: string | undefined;
  return async (route, body, from) => {
    cookie ??= /^Cookie: (.+)$/m.exec(
      execFileSync("pnpm", ["--silent", "fund:session"], {
        cwd: APP_DIR,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    )?.[1];
    if (cookie === undefined) throw new Error("fund:session gave no cookie.");
    const origin = localBaseUrl();
    const answer = await fetch(`${origin}${route}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Referer: `${origin}${from}`,
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    });
    if (!answer.ok) {
      throw new Error(
        `The site refused ${route}: ${String(answer.status)} ${(await answer.text()).slice(0, 200)}`,
      );
    }
  };
}

/** The owner sets a file back to an earlier version on the Files page. */
export function ownerSetsBack(): (
  path: string,
  version: number,
) => Promise<void> {
  const post = ownerPosts();
  return (path, version) =>
    post("/api/files/restore", { path, version }, "/files");
}
