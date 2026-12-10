import type { AssistantSession } from "#src/assistant/auth/types.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import type { MailAccountDeps } from "./accounts/open-imap-session.ts";

/** What the mail routes need from the running app. */
export interface MailHandlerDeps {
  isConfigured: () => boolean;
  /** The scope of the user of the session. */
  userScope: (session: AssistantSession) => UserScope;
  getSession: (request: Request) => Promise<AssistantSession | null>;
  /** Null when the credential key is missing. */
  getMailDeps: () => MailAccountDeps | null;
  now: () => Date;
  /** Runs a task after the response is sent: `after` from next/server. */
  runAfter: (task: () => Promise<unknown>) => void;
}
