import { normaliseEmail } from "@tuja/server-auth/normalise-email";

/**
 * Agents has one user. With `AGENTS_OWNER_EMAIL` set, only that address may
 * make an account. Without it, anyone may on a local server, and no one may
 * on a deployment.
 */
export function maySignUp(email: string): boolean {
  const ownerEmail = normaliseEmail(process.env.AGENTS_OWNER_EMAIL ?? "");
  if (ownerEmail) return normaliseEmail(email) === ownerEmail;
  return !process.env.VERCEL_URL;
}
