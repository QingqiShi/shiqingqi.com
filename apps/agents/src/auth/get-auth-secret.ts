/**
 * `AGENTS_AUTH_SECRET` signs the passkey challenge cookie and the cookie that
 * holds an emailed code. Set it once per deployment. A new value ends the
 * sign-ins that are in progress.
 */
export function getAuthSecret(): string | undefined {
  return process.env.AGENTS_AUTH_SECRET || undefined;
}
