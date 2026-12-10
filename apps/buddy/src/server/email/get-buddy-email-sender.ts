import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * Where the email goes, by the first rule that applies. With
 * `BUDDY_EMAIL_DIR`, each email is written to that folder and nothing is
 * sent (dev and tests). With `RESEND_API_KEY` and `BUDDY_EMAIL_FROM`, it is
 * sent through Resend. Under `next dev`, it is written to `.buddy-mail`.
 * Otherwise Buddy sends no email.
 */
export function getBuddyEmailSender(): EmailSender | null {
  return getEmailSender({
    appName: "Buddy",
    mailDir: process.env.BUDDY_EMAIL_DIR,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.BUDDY_EMAIL_FROM,
    devMailDir: DEV ? path.resolve(process.cwd(), ".buddy-mail") : undefined,
  });
}
