/**
 * Reads `TRIPS_AUTH_SECRET`, which signs the passkey challenge cookie and the
 * emailed-code cookie. Set it once per deployment. Changing it ends the
 * sign-ins in progress.
 */
export function getAuthSecret(): string | undefined {
  return process.env.TRIPS_AUTH_SECRET || undefined;
}
