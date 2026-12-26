import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * When `AGENTS_EMAIL_DIR` is set, writes each email to that folder and sends
 * nothing. Otherwise, when `RESEND_API_KEY` and `AGENTS_EMAIL_FROM` are set,
 * sends through Resend. Otherwise, under `next dev`, writes to
 * `.agents-mail`. Otherwise the app sends no email.
 */
export function getAgentsEmailSender(): EmailSender | null {
  return getEmailSender({
    appName: "Agents",
    mailDir: process.env.AGENTS_EMAIL_DIR,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.AGENTS_EMAIL_FROM,
    devMailDir: DEV ? path.resolve(process.cwd(), ".agents-mail") : undefined,
  });
}
