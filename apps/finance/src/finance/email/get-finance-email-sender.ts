import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * Picks the first that applies:
 * 1. `FINANCE_EMAIL_DIR` is set: writes each email to that folder and sends
 *    nothing (dev and e2e).
 * 2. `RESEND_API_KEY` and `FINANCE_EMAIL_FROM` are set: sends through Resend.
 * 3. Under `next dev`: writes to `.finance-mail`.
 * 4. Otherwise returns null, and Finance sends no email.
 */
export function getFinanceEmailSender(): EmailSender | null {
  return getEmailSender({
    appName: "Finance",
    mailDir: process.env.FINANCE_EMAIL_DIR,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.FINANCE_EMAIL_FROM,
    devMailDir: DEV ? path.resolve(process.cwd(), ".finance-mail") : undefined,
  });
}
