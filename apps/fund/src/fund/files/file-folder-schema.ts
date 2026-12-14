import { z } from "zod";

export const fileTeamSchema = z.enum(["current", "former"]);

/** The current team's files, or the former team's (`archived`). */
export type FileTeam = z.infer<typeof fileTeamSchema>;

const fileListItemSchema = z.object({
  path: z.string(),
  version: z.number(),
  reason: z.string(),
  /** An agent, or `owner` for the user; null when the runner did not see which agent made the change. */
  author: z.string().nullable(),
  /** When there is no author: the agents, one of whom made the change. */
  authorAmong: z.array(z.string()),
  /** The version whose content the user restored with this version. */
  restoredFrom: z.number().nullable(),
  /** The New York date when the version was written. */
  writtenOn: z.string(),
});

export type FileListItem = z.infer<typeof fileListItemSchema>;

/** One level of a team's files in a folder, as the files page lists it and `GET /api/files/folder` answers it. */
export const fileFolderSchema = z.object({
  folders: z.array(
    z.object({
      /** The folder's full path, without a `/` at the end. */
      path: z.string(),
      /** The folder's path below the folder that lists it. It has more than one part when a folder holds only one folder and no files. */
      label: z.string(),
      /** The files in the folder and in its folders. */
      count: z.number(),
      /** The agent whose own folder this is, when the folder that lists it is not inside that agent's own folder already. */
      owner: z.string().nullable(),
      /** The folder's own contents, when the page loaded them with it. */
      get contents() {
        return fileFolderSchema.optional();
      },
    }),
  ),
  files: z.array(fileListItemSchema),
});

export type FileFolderView = z.infer<typeof fileFolderSchema>;
export type ListedFolder = FileFolderView["folders"][number];
