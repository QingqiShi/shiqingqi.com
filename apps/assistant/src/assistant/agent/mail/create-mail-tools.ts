import { z } from "zod";
import type { AssistantModel } from "#src/assistant/ai/types.ts";
import type { MailFolder } from "#src/assistant/mail/imap/types.ts";
import {
  parseMailSafely,
  type ParsedMail,
} from "#src/assistant/mail/parse/parse-mail.ts";
import { agentTool, type AgentTools } from "../agent-tool.ts";
import type { AgentRunContext } from "../run-agent.ts";
import { accountKey, mailIds } from "./constants.ts";
import { createMailChangeTools } from "./create-mail-change-tools.ts";
import { createMailFolderTools } from "./create-mail-folder-tools.ts";
import { delimiterOf, destinationDenial } from "./destination-denial.ts";
import { listMail } from "./list-mail.ts";
import { eachFolder, locate, mailsOf, type Skipped } from "./locate.ts";
import type { MailHandles } from "./mail-handles.ts";
import {
  readMailWithReader,
  type MailSummary,
} from "./read-mail-with-reader.ts";
import type { RunMailAccounts } from "./run-mail-accounts.ts";
import type { MailToolStats } from "./types.ts";

/**
 * Limits for one run. They stop a runaway run, or a mail that talks the
 * agent into mass changes. A normal clean-up, such as merging a few
 * folders, stays within them. A call over a limit is denied as a whole.
 */
export const MAIL_TOOL_LIMITS = {
  /** Folders made, renamed or deleted. */
  folderChangesPerAccount: 20,
  moves: 500,
  flagChanges: 500,
  idsPerCall: 100,
  readsPerCall: 10,
  listPage: 50,
};

/** Enough of a mail for the reader. */
const BODY_BYTES = 64 * 1024;

type MailToolLimits = typeof MAIL_TOOL_LIMITS;

interface MailToolsInput {
  limits?: MailToolLimits;
  mailAccounts: RunMailAccounts;
  handles: MailHandles;
  reader: AssistantModel;
  run: AgentRunContext;
  /** The user's zone, for the days of list_mail. Default UTC. */
  timeZone?: string;
}

const listBound = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

function folderSummary(folder: MailFolder) {
  return {
    path: folder.path,
    specialUse: folder.specialUse,
    canMoveHere: destinationDenial(folder) === null,
  };
}

/**
 * The mail tools of an agent run. Every guardrail is in the tools, not in a
 * prompt. The tools can move mail, change its read and flagged state, and
 * make, rename and delete folders. They never move mail into Trash, Sent,
 * Drafts or a virtual folder, and they cannot delete or send mail. A folder
 * is deleted only when it is empty, and INBOX and the special-use folders
 * are never renamed or deleted. The tools act only on ids this run listed,
 * within the run's limits, and every change needs a reason and goes to the
 * action log.
 */
export function createMailTools({
  limits = MAIL_TOOL_LIMITS,
  mailAccounts,
  handles,
  reader,
  run,
  timeZone = "UTC",
}: MailToolsInput) {
  const stats: MailToolStats = {
    createdFolders: 0,
    renamedFolders: 0,
    deletedFolders: 0,
    moved: 0,
    markedRead: 0,
    markedUnread: 0,
    flagged: 0,
    unflagged: 0,
  };

  const tools = {
    list_accounts: agentTool({
      description:
        "The user's mail accounts in this run, each with the key the other tools take.",
      inputSchema: z.object({}),
      describe: () => ({ kind: "list_accounts" }),
      execute: () =>
        Promise.resolve({
          accounts: mailAccounts.accounts.map((account) => ({
            account: account.key,
            address: account.address,
            provider: account.provider,
          })),
        }),
    }),

    list_folders: agentTool({
      description:
        "The folders of one mail account. canMoveHere is false for folders that mail never goes into.",
      loadUpFront: true,
      inputSchema: z.object({ account: accountKey }),
      describe: () => ({ kind: "list_folders" }),
      execute: ({ account }) =>
        mailAccounts.use(account, (mailAccount) =>
          Promise.resolve({
            delimiter: delimiterOf(mailAccount.folders),
            folders: mailAccount.folders.map(folderSummary),
          }),
        ),
    }),

    list_mail: agentTool({
      description:
        "Lists mail of one folder by its headers, a page at a time, and gives each mail an id for the other tools. bulk is true for mailing lists and automatic mail. With since or before, a page can hold fewer mails than the limit: follow nextCursor until it is null.",
      loadUpFront: true,
      inputSchema: z.object({
        account: accountKey,
        folder: z.string().describe("A folder path from list_folders."),
        unreadOnly: z.boolean().optional(),
        since: listBound
          .optional()
          .describe(
            "Only mail received at or after this: a day in the user's time zone, YYYY-MM-DD, or an exact time, such as 2026-10-31T08:00:00Z.",
          ),
        before: listBound
          .optional()
          .describe(
            "Only mail received before this: a day in the user's time zone, YYYY-MM-DD, or an exact time, such as 2026-11-01T08:00:00Z.",
          ),
        order: z
          .enum(["oldest", "newest"])
          .optional()
          .describe("Default oldest."),
        limit: z.number().int().min(1).max(limits.listPage).optional(),
        cursor: z
          .string()
          .optional()
          .describe("The nextCursor of the page before, for the next page."),
      }),
      describe: ({ folder }) => ({ kind: "list_mail", folder }),
      execute: (input) => listMail({ mailAccounts, handles, timeZone }, input),
    }),

    read_mail: agentTool({
      description:
        "Reads mails for you. A separate model reads the text of each mail and returns its kind, a short summary, whether the user needs to see it, any warning, and the events it books, moves or cancels. You do not get the text itself. This does not mark mail read.",
      inputSchema: z.object({ ids: mailIds(limits.readsPerCall) }),
      describe: ({ ids }) => ({ kind: "read_mail", ...mailsOf(handles, ids) }),
      execute: async ({ ids }) => {
        const skipped: Skipped[] = [];
        const toRead: { id: string; mail: ParsedMail }[] = [];
        await eachFolder(
          { mailAccounts, handles },
          ids,
          skipped,
          async (mailAccount, group) => {
            const uidValidity = await mailAccount.select(group.folder, false);
            const found = await locate(
              mailAccount,
              handles,
              uidValidity,
              group.items,
              BODY_BYTES,
            );
            skipped.push(...found.skipped);
            for (const item of found.located) {
              toRead.push({
                id: item.id,
                mail: await parseMailSafely(item.message),
              });
            }
          },
        );
        const summaries =
          toRead.length > 0
            ? await readMailWithReader(reader, toRead, (usage) => {
                run.addUsage(reader.id, usage);
              })
            : new Map<string, MailSummary>();
        return {
          mails: toRead.flatMap(({ id }) => {
            const summary = summaries.get(id);
            if (!summary) {
              skipped.push({ id, why: "the reader gave no description." });
              return [];
            }
            return [{ id, ...summary }];
          }),
          skipped,
        };
      },
    }),

    ...createMailFolderTools({ limits, mailAccounts, handles, run, stats }),

    ...createMailChangeTools({ limits, mailAccounts, handles, run, stats }),
  } satisfies AgentTools;

  return { tools, stats };
}
