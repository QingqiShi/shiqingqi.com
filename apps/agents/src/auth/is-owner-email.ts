import { normaliseEmail } from "@tuja/server-auth/normalise-email";

/** Whether the address belongs to the owner of this repository, who gets the project of its agents. */
export function isOwnerEmail(email: string): boolean {
  const ownerEmail = normaliseEmail(process.env.AGENTS_OWNER_EMAIL ?? "");
  return ownerEmail !== "" && normaliseEmail(email) === ownerEmail;
}
