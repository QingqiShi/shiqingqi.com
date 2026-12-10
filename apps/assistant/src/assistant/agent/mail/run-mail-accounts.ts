import { and, eq, ne, sql } from "drizzle-orm";
import { mailAccounts, type MailProvider } from "#src/assistant/db/schema.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import {
  recordAccountError,
  recordAccountOk,
} from "#src/assistant/mail/accounts/check-account.ts";
import { describeSyncError } from "#src/assistant/mail/accounts/describe-sync-error.ts";
import {
  openImapSession,
  storedCredential,
  type MailAccountDeps,
} from "#src/assistant/mail/accounts/open-imap-session.ts";
import { recordWriteState } from "#src/assistant/mail/accounts/record-write-state.ts";
import type { StoredAccount } from "#src/assistant/mail/accounts/resolve-mail-account-auth.ts";
import { MoveUnsupportedError } from "#src/assistant/mail/imap/move-unsupported-error.ts";
import type {
  MailFolder,
  ImapSession,
} from "#src/assistant/mail/imap/types.ts";
import { ToolDenied } from "../agent-tool.ts";

const EMAIL_PATTERN = /[^\s<>"'@]+@[^\s<>"'@]+/g;

function serverResponseCodeOf(error: unknown) {
  return error instanceof Error &&
    "serverResponseCode" in error &&
    typeof error.serverResponseCode === "string"
    ? error.serverResponseCode
    : null;
}

/** A mail account as the model knows it: by a short key such as `a1`. */
interface RunAccount {
  key: string;
  id: string;
  provider: MailProvider;
  address: string;
}

/** Wraps each session of the run, including one opened again after the server closed it. */
export type SessionDecorator = (
  session: ImapSession,
  accountId: string,
) => ImapSession;

interface OpenOptions {
  /**
   * Leaves out accounts whose server cannot move mail. An inbox there always
   * holds mail, so a run that files mail would call the model for nothing.
   */
  mustMove?: boolean;
  /**
   * Retries an account that fails to open, up to `times` more times, each
   * after `wait`. It does not retry when only a reconnect can fix the
   * failure, or when the server refused the password: many bad logins can
   * make a provider lock the account, so a refused password waits for the
   * next run. The other accounts do not wait for the retries.
   */
  loginRetries?: { times: number; wait: () => Promise<void> };
  decorateSession?: SessionDecorator;
}

/** One logged-in account while a tool holds it. */
export interface HeldMailAccount {
  account: RunAccount;
  session: ImapSession;
  folders: readonly MailFolder[];
  /** The folder at `path`; a denial when the account has none. */
  folder(path: string): MailFolder;
  /** Opens a folder, for writes when `write` is set, unless it is open already; returns its UIDVALIDITY. */
  select(path: string, write: boolean): Promise<number>;
  /** Reads the folder list again after a tool made, renamed or deleted a folder. The next `select` then opens its folder again. */
  refreshFolders(): Promise<void>;
}

interface AccountState {
  account: RunAccount;
  stored: StoredAccount;
  session: ImapSession;
  canMove: boolean;
  folders: MailFolder[];
  open: { path: string; write: boolean; uidValidity: number } | null;
  /** Each tool call waits for the one before it: an IMAP session has one open folder. */
  queue: Promise<unknown>;
  /** The first error of the mail server in this run. */
  failure: unknown;
}

async function logIn(
  db: AssistantDb,
  userId: string,
  account: StoredAccount,
  deps: MailAccountDeps,
  decorateSession: SessionDecorator | undefined,
) {
  const session = await openImapSession(db, userId, account, deps);
  return decorateSession ? decorateSession(session, account.id) : session;
}

/**
 * The mail accounts of one user for one agent run. It opens each of the
 * user's accounts except those that wait for a reconnect, keeps each session
 * for the whole run, and records at the end whether each account worked.
 */
export class RunMailAccounts {
  readonly #db: AssistantDb;
  readonly #userId: string;
  readonly #deps: MailAccountDeps;
  readonly #decorateSession: SessionDecorator | undefined;
  readonly #states: Map<string, AccountState>;
  /** Accounts that did not open. Their errors are already recorded. */
  readonly failedAccounts: number;

  private constructor(
    db: AssistantDb,
    userId: string,
    deps: MailAccountDeps,
    decorateSession: SessionDecorator | undefined,
    states: AccountState[],
    failedAccounts: number,
  ) {
    this.#db = db;
    this.#userId = userId;
    this.#deps = deps;
    this.#decorateSession = decorateSession;
    this.#states = new Map(states.map((state) => [state.account.key, state]));
    this.failedAccounts = failedAccounts;
  }

  /**
   * Logs in to each account and reads its folders. An account that still
   * fails after its `loginRetries` gets its error recorded and takes no part
   * in the run. One whose server cannot move mail gets `move_unsupported` and
   * takes part, unless `mustMove` is set.
   */
  static async open(
    db: AssistantDb,
    userId: string,
    deps: MailAccountDeps,
    { mustMove = false, loginRetries, decorateSession }: OpenOptions = {},
  ): Promise<RunMailAccounts> {
    const now = deps.auth.now;
    const stored = await db
      .select({
        id: mailAccounts.id,
        provider: mailAccounts.provider,
        address: mailAccounts.address,
        credential: mailAccounts.credential,
      })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.userId, userId),
          ne(mailAccounts.status, "reconnect"),
        ),
      )
      .orderBy(sql`${mailAccounts.lastSyncedAt} asc nulls first`);
    const openAccount = async (
      account: StoredAccount,
      key: string,
    ): Promise<AccountState> => {
      let session: ImapSession | null = null;
      try {
        session = await logIn(db, userId, account, deps, decorateSession);
        const canMove = session.supportsMove();
        if (mustMove && !canMove) throw new MoveUnsupportedError();
        const folders = await session.listFolders();
        return {
          account: {
            key,
            id: account.id,
            provider: account.provider,
            address: account.address,
          },
          stored: account,
          session,
          canMove,
          folders,
          open: null,
          queue: Promise.resolve(),
          failure: null,
        };
      } catch (error) {
        await session?.close().catch(() => undefined);
        throw error;
      }
    };
    let failedAccounts = 0;
    const opened = await Promise.all(
      stored.map(async (account, index): Promise<AccountState | null> => {
        const key = `a${String(index + 1)}`;
        let latest = account;
        let failure: unknown;
        for (
          let attempt = 0;
          attempt <= (loginRetries?.times ?? 0);
          attempt += 1
        ) {
          const startedAt = Date.now();
          try {
            if (attempt > 0) {
              await loginRetries?.wait();
              // A failed login can store a new refresh token. Read it again.
              latest = {
                ...latest,
                credential: await storedCredential(db, userId, account.id),
              };
            }
            return await openAccount(latest, key);
          } catch (error) {
            failure = error;
            const { status, code, message } = describeSyncError(error);
            console.warn("Mail account did not open", {
              accountId: account.id,
              provider: account.provider,
              code,
              serverResponseCode: serverResponseCodeOf(error),
              attempt,
              elapsedMs: Date.now() - startedAt,
              message: message.replace(EMAIL_PATTERN, "<address>"),
            });
            if (
              error instanceof MoveUnsupportedError ||
              status !== "error" ||
              code === "password_refused"
            ) {
              break;
            }
          }
        }
        if (failure instanceof MoveUnsupportedError) {
          await recordWriteState(db, userId, account.id, failure, now());
          await recordAccountOk(db, userId, account.id, now());
        } else {
          failedAccounts += 1;
          await recordAccountError(db, userId, account.id, failure, now());
        }
        return null;
      }),
    );
    const states = opened.filter((state) => state !== null);
    return new RunMailAccounts(
      db,
      userId,
      deps,
      decorateSession,
      states,
      failedAccounts,
    );
  }

  get accounts(): RunAccount[] {
    return [...this.#states.values()].map((state) => state.account);
  }

  #state(key: string): AccountState {
    const state = this.#states.get(key);
    if (!state) {
      throw new ToolDenied(
        `Unknown account "${key}". Use a key that list_accounts gives.`,
      );
    }
    return state;
  }

  /**
   * Runs `task` with the account's session, after the tasks before it on
   * the same account. A session that the server closed is opened again. A
   * server error is kept for the account's status and thrown on.
   */
  use<T>(
    key: string,
    task: (mailAccount: HeldMailAccount) => Promise<T>,
  ): Promise<T> {
    const state = this.#state(key);
    const run = state.queue.then(async () => {
      try {
        if (!state.session.isUsable()) {
          await state.session.close().catch(() => undefined);
          // A login earlier in the run can store a new refresh token. Read it again.
          state.stored = {
            ...state.stored,
            credential: await storedCredential(
              this.#db,
              this.#userId,
              state.account.id,
            ),
          };
          state.session = await logIn(
            this.#db,
            this.#userId,
            state.stored,
            this.#deps,
            this.#decorateSession,
          );
          state.open = null;
        }
        return await task(this.#held(state));
      } catch (error) {
        if (!(error instanceof ToolDenied)) {
          state.failure ??= error;
          state.open = null;
        }
        throw error;
      }
    });
    state.queue = run.catch(() => undefined);
    return run;
  }

  #held(state: AccountState): HeldMailAccount {
    return {
      account: state.account,
      session: state.session,
      get folders() {
        return state.folders;
      },
      folder: (path) => {
        const found = state.folders.find((folder) => folder.path === path);
        if (!found) {
          throw new ToolDenied(
            `Account ${state.account.key} has no folder "${path}". Use a path that list_folders gives.`,
          );
        }
        return found;
      },
      select: async (path, write) => {
        if (state.open?.path === path && (state.open.write || !write)) {
          return state.open.uidValidity;
        }
        state.open = null;
        const opened = await state.session.openFolder(path, { write });
        state.open = { path, write, uidValidity: opened.uidValidity };
        return opened.uidValidity;
      },
      refreshFolders: async () => {
        state.open = null;
        state.folders = await state.session.listFolders();
      },
    };
  }

  /** Records whether each account worked in this run, and logs out. */
  async finish() {
    const now = this.#deps.auth.now;
    for (const state of this.#states.values()) {
      await state.queue;
      const { id } = state.account;
      if (state.failure === null) {
        await recordWriteState(
          this.#db,
          this.#userId,
          id,
          state.canMove ? null : new MoveUnsupportedError(),
          now(),
        );
        await recordAccountOk(this.#db, this.#userId, id, now());
      } else {
        await recordAccountError(
          this.#db,
          this.#userId,
          id,
          state.failure,
          now(),
        );
      }
      await state.session.close().catch(() => undefined);
    }
  }
}
