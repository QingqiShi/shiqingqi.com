import { z } from "zod";
import { setBackLine } from "../run-team-session.ts";
import { readTeamFiles } from "../sandboxed-folder.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { Checks } from "./checks.ts";

const filesSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      version: z.number(),
      content: z.string().optional(),
    }),
  ),
});

/**
 * Checks one file in the team's folder that the user set back: the version
 * that the server gives the runner, what the folder holds, and, when `told`
 * is given, whether that message tells the PM about the file.
 */
export async function checkSetBack({
  server,
  folders,
  pmId,
  checks,
  name,
  path,
  version,
  content,
  folder = content,
  told,
}: {
  server: ServerClient;
  folders: TeamFolders;
  pmId: string;
  checks: Checks;
  name: string;
  path: string;
  version: number;
  content: string;
  /** What the folder holds, when it is not what the server gives. */
  folder?: string;
  told?: string;
}): Promise<void> {
  const onServer = filesSchema
    .parse(await server.must("read_all_files", {}, pmId))
    .files.find((file) => file.path === path);
  const inFolder = (await readTeamFiles(folders, [path]))
    .get(path)
    ?.toString("utf8");
  checks.check(
    name,
    onServer?.version === version &&
      onServer.content === content &&
      inFolder === folder &&
      (told === undefined || told.includes(setBackLine(path))),
    `the server gives version ${String(onServer?.version)} ${JSON.stringify(onServer?.content)}; the folder holds ${JSON.stringify(inFolder)}`,
  );
}
