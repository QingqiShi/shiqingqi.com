import "server-only";
import path from "node:path";
import { getEmailSender } from "@tuja/server-email/get-email-sender";
import type { EmailSender } from "@tuja/server-email/types";
import { DEV } from "esm-env";

/**
 * Picks how Trips sends email, by the first rule that applies:
 * 1. `TRIPS_EMAIL_DIR` is set: write each email to that folder and send
 *    nothing (dev and e2e).
 * 2. `RESEND_API_KEY` and `TRIPS_EMAIL_FROM` are set: send through Resend.
 * 3. Under `next dev`: write each email to `.trips-mail`.
 * 4. Otherwise Trips sends no email.
 */
export function getTripsEmailSender(): EmailSender | null {
  return getEmailSender({
    appName: "Trips",
    mailDir: process.env.TRIPS_EMAIL_DIR,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.TRIPS_EMAIL_FROM,
    devMailDir: DEV ? path.resolve(process.cwd(), ".trips-mail") : undefined,
  });
}
