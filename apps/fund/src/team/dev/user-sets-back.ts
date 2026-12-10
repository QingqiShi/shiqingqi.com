import { execFileSync } from "node:child_process";
import { APP_DIR } from "#src/research/research-dir.ts";
import { appEnv, localBaseUrl } from "../server-client.ts";

/**
 * Acts as the user on the site, for the scripted days. It signs in to the
 * local site that `pnpm dev` runs (with `pnpm fund:session`) and posts to the
 * site's own routes, with the page `from` as the Referer. It never prints
 * the cookie.
 */
export function userPosts(): (
  route: string,
  body: object,
  from: string,
) => Promise<void> {
  if (appEnv().FUND_DATABASE_URL !== undefined) {
    throw new Error(
      "FUND_DATABASE_URL is set: the scripted user signs in to the local fund of `pnpm dev` only.",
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
        `The site denied ${route}: ${String(answer.status)} ${(await answer.text()).slice(0, 200)}`,
      );
    }
  };
}

/** The user sets a file back to an earlier version on the Files page. */
export function userSetsBack(): (
  path: string,
  version: number,
) => Promise<void> {
  const post = userPosts();
  return (path, version) =>
    post("/api/files/restore", { path, version }, "/files");
}
