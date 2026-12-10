import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type {
  CalendarConnector,
  CalendarSession,
} from "#src/assistant/calendar/caldav/types.ts";
import {
  agentActions,
  mailAccounts,
  type TodoActionKind,
} from "#src/assistant/db/schema.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import { recordAccountError } from "#src/assistant/mail/accounts/check-account.ts";
import {
  describeSyncError,
  RECONNECT_CODES,
  type SyncErrorCode,
} from "#src/assistant/mail/accounts/describe-sync-error.ts";
import {
  openImapSession,
  type MailAccountDeps,
} from "#src/assistant/mail/accounts/open-imap-session.ts";
import { ownAccount } from "#src/assistant/mail/accounts/own-account.ts";
import { resolveMailAccountAuth } from "#src/assistant/mail/accounts/resolve-mail-account-auth.ts";
import type {
  MailFolder,
  ImapSession,
} from "#src/assistant/mail/imap/types.ts";
import { uidWithMessageId } from "#src/assistant/mail/view/find-mail-anywhere.ts";
import { TODO_UNDO_DENIED, undoTodoAction } from "./undo-todo-action.ts";

export interface UndoDeps extends MailAccountDeps {
  calendarConnector: CalendarConnector;
}

/** Why an action was not undone. Nothing changed for it. */
export const UNDO_DENIED = [
  /** The mail is not in `folder` any more. */
  "mail-gone",
  /** `folder`, which the undo needs, does not exist any more. */
  "folder-gone",
  /** `folder` holds mail, so it stays. */
  "folder-not-empty",
  /** `folder` holds other folders, so it stays. */
  "folder-has-folders",
  /** A folder named `folder` exists already. */
  "folder-exists",
  /** The event is not in the calendar any more. */
  "event-gone",
  /** The event changed in the calendar since the assistant wrote it. */
  "event-changed",
  /** The mail account is no longer connected. */
  "account-gone",
  /** The mail account at `address` refused the login: it must be connected again. */
  "login-refused",
  /** The app could not log in to the mail account at `address` this time. */
  "login-failed",
  /** A mail or calendar command failed. */
  "failed",
  ...TODO_UNDO_DENIED,
] as const;
export type UndoDenied = (typeof UNDO_DENIED)[number];

export type UndoOutcome =
  | { actionId: string; undone: true }
  | {
      actionId: string;
      undone: false;
      denial: UndoDenied;
      folder?: string;
      address?: string;
      /** For `login-refused`: why the login can be fixed only by connecting the account again. */
      code?: SyncErrorCode;
    };

type UndoTarget = { actionIds: readonly string[] } | { runId: string };

type ActionRow = typeof agentActions.$inferSelect;

/** What a denied undo throws inside this module; it changes nothing. */
class Denied extends Error {
  readonly denial: UndoDenied;
  readonly folder: string | undefined;
  readonly address: string | undefined;
  readonly code: SyncErrorCode | undefined;

  constructor(
    denial: UndoDenied,
    {
      folder,
      address,
      code,
    }: { folder?: string; address?: string; code?: SyncErrorCode } = {},
  ) {
    super(denial);
    this.denial = denial;
    this.folder = folder;
    this.address = address;
    this.code = code;
  }
}

const SEEN = "\\Seen";
const FLAGGED = "\\Flagged";

const FLAG_UNDO = {
  mark_read: { flag: SEEN, set: false },
  mark_unread: { flag: SEEN, set: true },
  flag: { flag: FLAGGED, set: false },
  unflag: { flag: FLAGGED, set: true },
} as const;

const mailDetail = z.object({
  uidValidity: z.number().nullish(),
  uid: z.number().nullish(),
  toUidValidity: z.number().nullish(),
  toUid: z.number().nullish(),
});

const eventDetail = z.object({
  calendarUrl: z.string(),
  href: z.string(),
  etag: z.string().nullish(),
  previous: z
    .object({ href: z.string(), etag: z.string().nullable(), ics: z.string() })
    .optional(),
  undo: z.object({ etag: z.string().nullable() }).optional(),
});

/** One logged-in mail account for the undo, with the folder that it has open. */
class UndoMailAccount {
  readonly session: ImapSession;
  #folders: MailFolder[] | null = null;
  #open: { path: string; write: boolean; uidValidity: number } | null = null;

  constructor(session: ImapSession) {
    this.session = session;
  }

  async folders() {
    this.#folders ??= await this.session.listFolders();
    return this.#folders;
  }

  async has(path: string) {
    return (await this.folders()).some((folder) => folder.path === path);
  }

  async inside(path: string) {
    const folders = await this.folders();
    const delimiter = folders.find((folder) => folder.delimiter)?.delimiter;
    if (!delimiter) return [];
    return folders.filter((folder) =>
      folder.path.startsWith(`${path}${delimiter}`),
    );
  }

  folderChanged() {
    this.#folders = null;
    this.#open = null;
  }

  async select(path: string, write: boolean) {
    if (this.#open?.path === path && (this.#open.write || !write)) {
      return this.#open.uidValidity;
    }
    this.#open = null;
    const opened = await this.session.openFolder(path, { write });
    this.#open = { path, write, uidValidity: opened.uidValidity };
    return opened.uidValidity;
  }

  /**
   * Returns the UID of the mail in `path`, or null when the folder does not
   * hold it. It tries the UID that the action noted first, then looks the
   * mail up by its Message-ID. It reads each candidate, so that only the same
   * mail matches.
   */
  async find(
    path: string,
    messageId: string,
    hint: { uidValidity?: number | null; uid?: number | null },
  ) {
    if (!(await this.has(path))) return null;
    const uidValidity = await this.select(path, true);
    return uidWithMessageId(
      this.session,
      messageId,
      hint.uid && hint.uidValidity === uidValidity ? [hint.uid] : [],
    );
  }
}

/**
 * Undoes changes that agents made for one user, newest first. A moved mail
 * goes back to its folder, and read and flag changes flip back. A created
 * folder is deleted when it is empty, a deleted folder is created again, and
 * a rename is reversed. A created event is deleted, and an updated or deleted
 * event goes back to the ICS kept before the change. A to-do returns to what
 * it was (`undoTodoAction`). Each undone action gets `undone_at`. When an
 * action cannot be undone because its mail, event or to-do is gone or
 * changed, it stays as it is and the others go on. It never deletes mail.
 *
 * Returns null when no action of the target belongs to the user.
 */
export async function undoAgentActions(
  { db, userId, now }: { db: AssistantDb; userId: string; now: () => Date },
  deps: UndoDeps,
  target: UndoTarget,
): Promise<UndoOutcome[] | null> {
  const rows = await db
    .select()
    .from(agentActions)
    .where(
      and(
        eq(agentActions.userId, userId),
        "runId" in target
          ? eq(agentActions.runId, target.runId)
          : inArray(agentActions.id, [...target.actionIds]),
      ),
    )
    .orderBy(desc(agentActions.createdAt));
  if (rows.length === 0) return null;

  const heldAccounts = new Map<string, Promise<UndoMailAccount>>();
  const calendars = new Map<string, Promise<CalendarSession>>();

  async function storedAccount(accountId: string | null) {
    if (accountId === null) throw new Denied("account-gone");
    const account = (
      await db
        .select({
          id: mailAccounts.id,
          provider: mailAccounts.provider,
          address: mailAccounts.address,
          credential: mailAccounts.credential,
        })
        .from(mailAccounts)
        .where(ownAccount(userId, accountId))
    ).at(0);
    if (!account) throw new Denied("account-gone");
    return account;
  }

  /**
   * Throws a denial after a failed login. When the server refused the login,
   * it records the error on the account, as a run does. The denial is
   * `login-refused` when the account then needs to be connected again, so that
   * Mail accounts offers that, and `login-failed` otherwise.
   */
  async function refuseLogin(
    error: unknown,
    account: { id: string; address: string },
  ): Promise<never> {
    const { status, code } = describeSyncError(error);
    if (status === "reconnect" || code === "password_refused") {
      const recorded = await recordAccountError(
        db,
        userId,
        account.id,
        error,
        now(),
      );
      if (RECONNECT_CODES.has(recorded)) {
        throw new Denied("login-refused", {
          address: account.address,
          code: recorded,
        });
      }
    }
    throw new Denied("login-failed", { address: account.address });
  }

  function mailAccountOf(accountId: string | null) {
    const key = accountId ?? "";
    let mailAccount = heldAccounts.get(key);
    if (!mailAccount) {
      mailAccount = storedAccount(accountId).then(
        async (account) =>
          new UndoMailAccount(
            await openImapSession(db, userId, account, deps).catch(
              (error: unknown) => refuseLogin(error, account),
            ),
          ),
      );
      heldAccounts.set(key, mailAccount);
    }
    return mailAccount;
  }

  function calendarOf(accountId: string | null) {
    const key = accountId ?? "";
    let calendar = calendars.get(key);
    if (!calendar) {
      calendar = storedAccount(accountId).then(async (account) => {
        const auth = await resolveMailAccountAuth(
          db,
          userId,
          account,
          deps.auth,
        ).catch((error: unknown) => refuseLogin(error, account));
        if (!("pass" in auth)) {
          throw new Denied("failed", { address: account.address });
        }
        return deps.calendarConnector({ user: auth.user, pass: auth.pass });
      });
      calendars.set(key, calendar);
    }
    return calendar;
  }

  /**
   * Returns the etag that the event has when only agents changed it since:
   * the etag from the last write or undo of any action on the event. Throws
   * `event-changed` while a later action on the event is not undone, or when
   * somebody else changed the event between this action and the next, because
   * the undo would overwrite that change.
   */
  async function knownEtag(row: ActionRow, own: z.infer<typeof eventDetail>) {
    const writes = (
      await db
        .select({
          id: agentActions.id,
          createdAt: agentActions.createdAt,
          undoneAt: agentActions.undoneAt,
          detail: agentActions.detail,
        })
        .from(agentActions)
        .where(
          and(
            eq(agentActions.userId, userId),
            // Old actions name an event on caldav.icloud.com, and new ones on
            // the account's own iCloud host, at the same path.
            sql`regexp_replace(${agentActions.detail}->>'href', '^https?://[^/]+', '') = ${new URL(own.href).pathname}`,
          ),
        )
    ).flatMap((write) => {
      const detail = eventDetail.safeParse(write.detail).data;
      return detail ? [{ ...write, detail }] : [];
    });
    const later = writes
      .filter(
        (write) =>
          write.id !== row.id &&
          // Two writes at the same time have no known order. Count the other
          // write as later, so that the undo is denied and removes no change.
          write.createdAt.getTime() >= row.createdAt.getTime(),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    if (later.some((write) => write.undoneAt === null)) {
      throw new Denied("event-changed");
    }
    const next = later.at(0);
    if (
      next &&
      row.kind !== "delete_event" &&
      (next.detail.previous?.etag ?? null) !== (own.etag ?? null)
    ) {
      throw new Denied("event-changed");
    }
    let latest: { at: number; etag: string | null } | null = null;
    for (const { detail, ...write } of writes) {
      const seen = [
        { at: write.createdAt.getTime(), etag: detail.etag ?? null },
        ...(write.undoneAt && detail.undo
          ? [{ at: write.undoneAt.getTime(), etag: detail.undo.etag }]
          : []),
      ];
      for (const entry of seen) {
        if (!latest || entry.at >= latest.at) latest = entry;
      }
    }
    return latest?.etag ?? null;
  }

  async function undoMove(row: ActionRow) {
    const mailAccount = await mailAccountOf(row.accountId);
    const detail = mailDetail.safeParse(row.detail ?? {}).data ?? {};
    const from = row.fromFolder ?? "";
    const to = row.toFolder ?? "";
    if (!(await mailAccount.has(from)))
      throw new Denied("folder-gone", { folder: from });
    const uid = await mailAccount.find(to, row.messageId ?? "", {
      uidValidity: detail.toUidValidity,
      uid: detail.toUid,
    });
    if (uid === null) throw new Denied("mail-gone", { folder: to });
    await mailAccount.session.moveMessages([uid], from);
  }

  async function undoFlag(row: ActionRow, kind: keyof typeof FLAG_UNDO) {
    const mailAccount = await mailAccountOf(row.accountId);
    const detail = mailDetail.safeParse(row.detail ?? {}).data ?? {};
    const { flag, set } = FLAG_UNDO[kind];
    const folder = row.fromFolder ?? "";
    const uid = await mailAccount.find(folder, row.messageId ?? "", detail);
    if (uid === null) throw new Denied("mail-gone", { folder });
    if (set) await mailAccount.session.addFlags([uid], [flag]);
    else await mailAccount.session.removeFlags([uid], [flag]);
  }

  async function undoFolder(row: ActionRow) {
    const mailAccount = await mailAccountOf(row.accountId);
    if (row.kind === "create_folder") {
      const path = row.toFolder ?? "";
      if (!(await mailAccount.has(path))) return;
      if ((await mailAccount.inside(path)).length > 0) {
        throw new Denied("folder-has-folders", { folder: path });
      }
      const folder = (await mailAccount.folders()).find(
        (entry) => entry.path === path,
      );
      if (folder?.selectable) {
        await mailAccount.select(path, false);
        if ((await mailAccount.session.searchUids({})).length > 0) {
          throw new Denied("folder-not-empty", { folder: path });
        }
      }
      await mailAccount.session.deleteEmptyFolder(path);
    } else if (row.kind === "rename_folder") {
      const old = row.fromFolder ?? "";
      const renamed = row.toFolder ?? "";
      const hasOld = await mailAccount.has(old);
      const hasRenamed = await mailAccount.has(renamed);
      if (hasOld && !hasRenamed) return;
      if (!hasRenamed) throw new Denied("folder-gone", { folder: renamed });
      if (hasOld) throw new Denied("folder-exists", { folder: old });
      await mailAccount.session.renameFolder(renamed, old);
    } else {
      const path = row.fromFolder ?? "";
      if (await mailAccount.has(path)) return;
      await mailAccount.session.createFolder(path);
    }
    mailAccount.folderChanged();
  }

  /** Returns the etag that the event has after the undo, when it still exists. */
  async function undoEvent(row: ActionRow): Promise<string | null> {
    const detail = eventDetail.safeParse(row.detail).data;
    if (!detail) throw new Denied("failed");
    const session = await calendarOf(row.accountId);
    const current = await session.getEvent(detail.href);
    if (row.kind === "delete_event") {
      if (!detail.previous) throw new Denied("failed");
      if (current) throw new Denied("event-changed");
      await knownEtag(row, detail);
      const filename = decodeURIComponent(
        new URL(detail.href).pathname.split("/").at(-1) ?? "",
      );
      const created = await session.createEvent(
        detail.calendarUrl,
        filename,
        detail.previous.ics,
      );
      return (
        created.etag ?? (await session.getEvent(created.url))?.etag ?? null
      );
    }
    if (!current) {
      if (row.kind === "create_event") return null;
      throw new Denied("event-gone");
    }
    const known = await knownEtag(row, detail);
    if (known !== null && current.etag !== known) {
      throw new Denied("event-changed");
    }
    if (row.kind === "create_event") {
      await session.deleteEvent(detail.href, current.etag);
      return null;
    }
    if (!detail.previous) throw new Denied("failed");
    const written = await session.updateEvent(
      detail.href,
      detail.previous.ics,
      current.etag,
    );
    return written.etag ?? (await session.getEvent(detail.href))?.etag ?? null;
  }

  function markUndone(
    tx: AssistantDb,
    row: ActionRow,
    detail: ActionRow["detail"],
  ) {
    return tx
      .update(agentActions)
      .set({ undoneAt: now(), detail })
      .where(
        and(
          eq(agentActions.id, row.id),
          eq(agentActions.userId, userId),
          isNull(agentActions.undoneAt),
        ),
      );
  }

  function undoTodo(row: ActionRow, kind: TodoActionKind) {
    return db.transaction(async (tx) => {
      const result = await undoTodoAction(
        { tx, userId, now: now() },
        kind,
        row.detail,
      );
      if ("denial" in result) throw new Denied(result.denial);
      await markUndone(tx, row, {
        ...row.detail,
        undo: { kept: result.kept },
      });
    });
  }

  async function undoOne(row: ActionRow) {
    let detail = row.detail;
    switch (row.kind) {
      case "add_todo":
      case "update_todo":
      case "complete_todo":
      case "mark_waiting":
      case "reply_came":
        await undoTodo(row, row.kind);
        return;
      case "move":
        await undoMove(row);
        break;
      case "mark_read":
      case "mark_unread":
      case "flag":
      case "unflag":
        await undoFlag(row, row.kind);
        break;
      case "create_folder":
      case "rename_folder":
      case "delete_folder":
        await undoFolder(row);
        break;
      case "create_event":
      case "update_event":
      case "delete_event":
        detail = { ...row.detail, undo: { etag: await undoEvent(row) } };
        break;
    }
    await markUndone(db, row, detail);
  }

  const outcomes: UndoOutcome[] = [];
  try {
    for (const row of rows) {
      if (row.undoneAt) {
        outcomes.push({ actionId: row.id, undone: true });
        continue;
      }
      try {
        await undoOne(row);
        outcomes.push({ actionId: row.id, undone: true });
      } catch (error) {
        if (error instanceof Denied) {
          outcomes.push({
            actionId: row.id,
            undone: false,
            denial: error.denial,
            ...(error.folder === undefined ? {} : { folder: error.folder }),
            ...(error.address === undefined ? {} : { address: error.address }),
            ...(error.code === undefined ? {} : { code: error.code }),
          });
        } else {
          console.error(
            "Undo failed",
            row.kind,
            error instanceof Error ? error.message : String(error),
          );
          outcomes.push({ actionId: row.id, undone: false, denial: "failed" });
        }
      }
    }
  } finally {
    for (const mailAccount of heldAccounts.values()) {
      await mailAccount
        .then((opened) => opened.session.close())
        .catch(() => undefined);
    }
  }
  return outcomes;
}
