import path from "node:path";

export const APP_DIR = path.resolve(import.meta.dirname, "../..");

/**
 * The real fund's folder. Outside every home folder, so that the paths the
 * team's sandbox shows name no user.
 */
export const DEFAULT_TEAM_DIR = "/Users/Shared/fund-team";

/**
 * The folder for a local platform: `pnpm dev`, the canned days and the
 * tools run by hand. The runner saves what the folder holds to its
 * platform, so test files must never be in the real fund's folder.
 */
export const DEV_TEAM_DIR = "/Users/Shared/fund-team-dev";

function isDeployed(baseUrl: string | undefined): boolean {
  if (baseUrl === undefined) return false;
  const { hostname } = new URL(baseUrl);
  return !/^(localhost|.*\.localhost|127\.0\.0\.1|\[::1\])$/i.test(hostname);
}

/**
 * The team's folder: `FUND_TEAM_DIR`, or `DEFAULT_TEAM_DIR` when `baseUrl`
 * is a deployed platform, or `DEV_TEAM_DIR`.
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
