import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * `BUDDY_EMAIL_DIR` writes each email to that folder and sends nothing
 * (dev and tests); else `RESEND_API_KEY` with `BUDDY_EMAIL_FROM` sends
 * through Resend; else `next dev` writes to `.buddy-mail`; else Buddy
 * sends no email.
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
