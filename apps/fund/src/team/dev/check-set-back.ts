import { z } from "zod";
import type { PlatformClient } from "../platform-client.ts";
import { setBackLine } from "../run-meeting.ts";
import { readTeamFiles } from "../sandboxed-folder.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { Checks } from "./checks.ts";

const filesSchema = z.object({
  files: z.array(
    z.object({ path: z.string(), version: z.number(), content: z.string() }),
  ),
});

/**
 * One check of a file of the team's folder that the owner set back: the
 * version that the platform gives the runner, what the folder holds, and
 * whether the chair was told in the message `told`.
 */
export async function checkSetBack({
  platform,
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
  platform: PlatformClient;
  folders: TeamFolders;
  pmId: string;
  checks: Checks;
  name: string;
  path: string;
  version: number;
  content: string;
  /** What the folder holds, when it is not what the platform gives. */
  folder?: string;
  told?: string;
}): Promise<void> {
  const onPlatform = filesSchema
    .parse(await platform.must("read_all_files", {}, pmId))
    .files.find((file) => file.path === path);
  const inFolder = (await readTeamFiles(folders, [path]))
    .get(path)
    ?.toString("utf8");
  checks.check(
    name,
    onPlatform?.version === version &&
      onPlatform.content === content &&
      inFolder === folder &&
      (told === undefined || told.includes(setBackLine(path))),
    `the platform gives version ${String(onPlatform?.version)} ${JSON.stringify(onPlatform?.content)}; the folder holds ${JSON.stringify(inFolder)}`,
  );
}
