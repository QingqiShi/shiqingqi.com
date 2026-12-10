import { z } from "zod";
import type { MailFolder } from "#src/assistant/mail/imap/types.ts";
import { agentTool, ToolDenied, type AgentTools } from "../agent-tool.ts";
import type { AgentRunContext } from "../run-agent.ts";
import { accountKey, reason } from "./constants.ts";
import {
  delimiterOf,
  destinationDenial,
  findFolderNamed,
  isInbox,
  newFolderName,
} from "./destination-denial.ts";
import type { MailHandles } from "./mail-handles.ts";
import type { HeldMailAccount, RunMailAccounts } from "./run-mail-accounts.ts";
import type { MailToolStats } from "./types.ts";

export function createMailFolderTools({
  limits,
  mailAccounts,
  handles,
  run,
  stats,
}: {
  limits: { folderChangesPerAccount: number };
  mailAccounts: RunMailAccounts;
  handles: MailHandles;
  run: AgentRunContext;
  stats: MailToolStats;
}) {
  const folderChangesIn = new Map<string, number>();

  /** Takes one of the account's folder changes, or denies when none is left. */
  function takeFolderChange(mailAccount: HeldMailAccount) {
    const key = mailAccount.account.key;
    const made = folderChangesIn.get(key) ?? 0;
    if (made >= limits.folderChangesPerAccount) {
      throw new ToolDenied(
        `This run has made, renamed or deleted ${String(made)} folders in ${key}, the most it may.`,
      );
    }
    folderChangesIn.set(key, made + 1);
  }

  /** The folders inside `folder`, at any depth. */
  function foldersInside(mailAccount: HeldMailAccount, folder: MailFolder) {
    const delimiter = folder.delimiter ?? delimiterOf(mailAccount.folders);
    if (!delimiter) return [];
    return mailAccount.folders.filter((other) =>
      other.path.startsWith(`${folder.path}${delimiter}`),
    );
  }

  /** Why a folder may not be renamed or deleted, or null when it may. */
  function folderChangeDenial(
    mailAccount: HeldMailAccount,
    folder: MailFolder,
  ) {
    if (isInbox(folder)) return "INBOX is never renamed or deleted.";
    if (folder.specialUse !== null) {
      return `"${folder.path}" (${folder.specialUse}) is never renamed or deleted.`;
    }
    const special = foldersInside(mailAccount, folder).find(
      (inside) => inside.specialUse !== null,
    );
    if (special) {
      return `"${folder.path}" holds "${special.path}" (${String(special.specialUse)}), so it is never renamed or deleted.`;
    }
    return null;
  }

  return {
    create_folder: agentTool({
      description:
        "Makes a folder, at the top level or inside parent. When a folder of that name exists, ignoring case and spaces, it gives that folder back instead.",
      inputSchema: z.object({
        account: accountKey,
        name: z.string().min(1).max(100),
        parent: z
          .string()
          .optional()
          .describe("The path of an existing folder to make it in."),
        reason,
      }),
      describe: ({ name }) => ({ kind: "create_folder", folder: name }),
      execute: (input) =>
        mailAccounts.use(input.account, async (mailAccount) => {
          const delimiter = delimiterOf(mailAccount.folders);
          const name = newFolderName(input.name, delimiter);
          if (!name) throw new ToolDenied("That folder name is empty.");
          let path = name;
          if (input.parent !== undefined) {
            const parent = mailAccount.folder(input.parent);
            if (parent.specialUse !== null) {
              throw new ToolDenied(
                `No folder is made inside "${parent.path}" (${parent.specialUse}).`,
              );
            }
            if (!delimiter) {
              throw new ToolDenied(
                "This mail account has no folders inside folders.",
              );
            }
            path = `${parent.path}${delimiter}${name}`;
          }
          const existing = findFolderNamed(path, mailAccount.folders);
          if (existing) {
            return {
              folder: existing.path,
              created: false,
              canMoveHere: destinationDenial(existing) === null,
            };
          }
          takeFolderChange(mailAccount);
          await mailAccount.session.createFolder(path);
          stats.createdFolders += 1;
          await mailAccount.refreshFolders();
          await run.logAction({
            accountId: mailAccount.account.id,
            kind: "create_folder",
            toFolder: path,
            reason: input.reason,
          });
          return { folder: path, created: true, canMoveHere: true };
        }),
    }),

    rename_folder: agentTool({
      description:
        "Renames a folder, or moves it inside another parent; its mail and the folders inside it go with it. The mail ids of this run keep working.",
      inputSchema: z.object({
        account: accountKey,
        folder: z.string().describe("The path of the folder to rename."),
        name: z.string().min(1).max(100).describe("Its new name."),
        parent: z
          .string()
          .nullable()
          .optional()
          .describe(
            "The path of the folder to put it in; null for the top level. Leave it out to keep the parent it has.",
          ),
        reason,
      }),
      describe: ({ folder, name }) => ({
        kind: "rename_folder",
        folder,
        newName: name,
      }),
      execute: (input) =>
        mailAccounts.use(input.account, async (mailAccount) => {
          const folder = mailAccount.folder(input.folder);
          const denial = folderChangeDenial(mailAccount, folder);
          if (denial) throw new ToolDenied(denial);
          const delimiter = delimiterOf(mailAccount.folders);
          const name = newFolderName(input.name, delimiter);
          if (!name) throw new ToolDenied("That folder name is empty.");
          let parentPath: string | null =
            delimiter && folder.path.includes(delimiter)
              ? folder.path.slice(0, folder.path.lastIndexOf(delimiter))
              : null;
          if (input.parent !== undefined) parentPath = input.parent;
          if (parentPath !== null) {
            const parent = mailAccount.folder(parentPath);
            if (parent.specialUse !== null) {
              throw new ToolDenied(
                `No folder goes inside "${parent.path}" (${parent.specialUse}).`,
              );
            }
            if (
              parent.path === folder.path ||
              foldersInside(mailAccount, folder).includes(parent)
            ) {
              throw new ToolDenied("A folder cannot go inside itself.");
            }
            if (!delimiter) {
              throw new ToolDenied(
                "This mail account has no folders inside folders.",
              );
            }
          }
          const path =
            parentPath === null || delimiter === null
              ? name
              : `${parentPath}${delimiter}${name}`;
          if (path === folder.path) {
            return { folder: path, renamed: false };
          }
          const existing = findFolderNamed(path, mailAccount.folders);
          if (existing && existing.path !== folder.path) {
            throw new ToolDenied(
              `"${existing.path}" exists already. To merge the two, move the mail of one into the other.`,
            );
          }
          takeFolderChange(mailAccount);
          await mailAccount.session.renameFolder(folder.path, path);
          stats.renamedFolders += 1;
          handles.renameFolder(
            mailAccount.account.key,
            folder.path,
            path,
            delimiter,
          );
          await mailAccount.refreshFolders();
          await run.logAction({
            accountId: mailAccount.account.id,
            kind: "rename_folder",
            fromFolder: folder.path,
            toFolder: path,
            reason: input.reason,
          });
          return { folder: path, renamed: true };
        }),
    }),

    delete_folder: agentTool({
      description:
        "Deletes a folder that holds no mail and no other folders. It never deletes mail: move the mail out first.",
      inputSchema: z.object({
        account: accountKey,
        folder: z.string().describe("The path of the folder to delete."),
        reason,
      }),
      describe: ({ folder }) => ({ kind: "delete_folder", folder }),
      execute: (input) =>
        mailAccounts.use(input.account, async (mailAccount) => {
          const folder = mailAccount.folder(input.folder);
          const denial = folderChangeDenial(mailAccount, folder);
          if (denial) throw new ToolDenied(denial);
          if (foldersInside(mailAccount, folder).length > 0) {
            throw new ToolDenied(
              `"${folder.path}" holds other folders. Delete or move them first.`,
            );
          }
          if (folder.selectable) {
            await mailAccount.select(folder.path, false);
            const held = await mailAccount.session.searchUids({});
            if (held.length > 0) {
              throw new ToolDenied(
                `"${folder.path}" holds ${String(held.length)} mails. Move them out first.`,
              );
            }
          }
          takeFolderChange(mailAccount);
          await mailAccount.session.deleteEmptyFolder(folder.path);
          stats.deletedFolders += 1;
          await mailAccount.refreshFolders();
          await run.logAction({
            accountId: mailAccount.account.id,
            kind: "delete_folder",
            fromFolder: folder.path,
            reason: input.reason,
          });
          return { deleted: folder.path };
        }),
    }),
  } satisfies AgentTools;
}
