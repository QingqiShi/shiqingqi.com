import { makeFileEmailSender } from "./make-file-email-sender.ts";
import { makeResendEmailSender } from "./make-resend-email-sender.ts";
import type { EmailSender } from "./types.ts";

const loggedDevMailDirs = new Set<string>();

/**
 * The sender of an app. With `mailDir`, each email is written to that folder
 * and nothing is sent (dev and tests); else `apiKey` with `from` sends
 * through Resend; else, with `devMailDir`, each email is written to that
 * folder; else the app sends no email.
 */
export function getEmailSender({
  appName,
  mailDir,
  apiKey,
  from,
  devMailDir,
}: {
  /** For the line that says where the emails of `next dev` go. */
  appName: string;
  mailDir: string | undefined;
  apiKey: string | undefined;
  from: string | undefined;
  /** Give it only under `next dev`. */
  devMailDir: string | undefined;
}): EmailSender | null {
  if (mailDir) return makeFileEmailSender(mailDir);
  if (apiKey && from) return makeResendEmailSender({ apiKey, from });
  if (devMailDir) {
    if (!loggedDevMailDirs.has(devMailDir)) {
      loggedDevMailDirs.add(devMailDir);
      console.info(`${appName} emails are written to ${devMailDir}`);
    }
    return makeFileEmailSender(devMailDir);
  }
  return null;
}
