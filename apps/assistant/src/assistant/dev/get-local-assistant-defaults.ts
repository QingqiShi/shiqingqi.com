function localAssistantDatabaseUrl(port: number): string {
  return `postgres://postgres:postgres@127.0.0.1:${String(port)}/postgres`;
}

/**
 * Returns the settings that local development adds to `env`, leaving out the
 * ones that the developer set. Returns null when the developer set
 * `ASSISTANT_DATABASE_URL`, even to an empty value. The secrets are
 * placeholders, not real secrets.
 */
export function getLocalAssistantDefaults(
  env: Partial<Record<string, string>>,
  databasePort: number,
): Record<string, string> | null {
  if (env.ASSISTANT_DATABASE_URL !== undefined) return null;
  const defaults = {
    ASSISTANT_DATABASE_URL: localAssistantDatabaseUrl(databasePort),
    ASSISTANT_AUTH_SECRET: "local-assistant-auth-secret",
    ASSISTANT_CREDENTIAL_KEY: "bG9jYWwtYXNzaXN0YW50LWNyZWRlbnRpYWwta2V5LTM=",
  };
  return Object.fromEntries(
    Object.entries(defaults).filter(([name]) => env[name] === undefined),
  );
}
