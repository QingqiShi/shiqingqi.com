import path from "node:path";

export const APP_DIR = path.resolve(import.meta.dirname, "../..");

/**
 * The real fund's folder. It is outside every home folder, so that the
 * paths in the team's sandbox name no user.
 */
export const DEFAULT_TEAM_DIR = "/Users/Shared/fund-team";

/**
 * The folder for a local server: `pnpm dev`, the scripted days and the
 * tools run by hand. The runner saves the folder's contents to its server,
 * so test files must never go in the real fund's folder.
 */
export const DEV_TEAM_DIR = "/Users/Shared/fund-team-dev";

function isDeployed(baseUrl: string | undefined): boolean {
  if (baseUrl === undefined) return false;
  const { hostname } = new URL(baseUrl);
  return !/^(localhost|.*\.localhost|127\.0\.0\.1|\[::1\])$/i.test(hostname);
}

/**
 * The team's folder: `FUND_TEAM_DIR` when it is set; otherwise
 * `DEFAULT_TEAM_DIR` when `baseUrl` is a deployed server, and `DEV_TEAM_DIR`
 * when it is not.
 */
export function teamDir(
  env: Partial<Record<string, string>>,
  baseUrl?: string,
): string {
  return path.resolve(
    env.FUND_TEAM_DIR ||
      (isDeployed(baseUrl) ? DEFAULT_TEAM_DIR : DEV_TEAM_DIR),
  );
}

/** The research folder: `research` in the team's folder. */
export function researchDir(env: Partial<Record<string, string>>): string {
  return path.join(teamDir(env), "research");
}
