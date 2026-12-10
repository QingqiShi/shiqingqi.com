function localBuddyDatabaseUrl(port: number): string {
  return `postgres://postgres:postgres@127.0.0.1:${String(port)}/postgres`;
}

/**
 * The settings that local development adds to `env`, leaving out any that
 * the developer set. Null when the developer set `BUDDY_DATABASE_URL`, even
 * to an empty value. The auth secret is a placeholder, not a real secret.
 */
export function getLocalBuddyDefaults(
  env: Partial<Record<string, string>>,
  databasePort: number,
): Record<string, string> | null {
  if (env.BUDDY_DATABASE_URL !== undefined) return null;
  const defaults = {
    BUDDY_DATABASE_URL: localBuddyDatabaseUrl(databasePort),
    BUDDY_AUTH_SECRET: "local-buddy-auth-secret",
  };
  return Object.fromEntries(
    Object.entries(defaults).filter(([name]) => env[name] === undefined),
  );
}
