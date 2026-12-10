import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * `ASSISTANT_EMAIL_DIR` writes each email to that folder and sends nothing
 * (dev and e2e); else `RESEND_API_KEY` with `ASSISTANT_EMAIL_FROM` sends
 * through Resend; else `next dev` writes to `.assistant-mail`; else
 * Assistant sends no email.
 */
export function getAssistantEmailSender(): EmailSender | null {
  return getEmailSender({
    appName: "Assistant",
    mailDir: process.env.ASSISTANT_EMAIL_DIR,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.ASSISTANT_EMAIL_FROM,
    devMailDir: DEV
      ? path.resolve(process.cwd(), ".assistant-mail")
      : undefined,
  });
}
