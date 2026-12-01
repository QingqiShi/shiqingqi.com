import { PLAYBOOK_PATH } from "#src/fund/files/check-file-path.ts";
import type { PlatformClient } from "../platform-client.ts";
import { playbookLine } from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import { filesSchema, type Received } from "./check-record.ts";
import { count, type Checks } from "./checks.ts";

/**
 * Checks that in each run every seat's first message holds the playbook
 * line once and no later message holds it. A turn that failed gives the
 * seat its first message again.
 */
export async function checkPlaybook({
  platform,
  pmId,
  folders,
  runs,
  checks,
}: {
  platform: PlatformClient;
  pmId: string;
  folders: TeamFolders;
  runs: readonly (readonly Received[])[];
  checks: Checks;
}): Promise<void> {
  const text = filesSchema
    .parse(await platform.must("read_all_files", {}, pmId))
    .files.find((file) => file.path === PLAYBOOK_PATH)?.content;
  const block = playbookLine(folders.files);
  const problems = runs.flatMap((turns, index) =>
    [...new Set(turns.map((turn) => turn.seat))].flatMap((seat) => {
      let due = true;
      return turns
        .filter((turn) => turn.seat === seat)
        .flatMap((turn, at) => {
          const found = count(turn.prompt, block);
          const wanted = due ? 1 : 0;
          if (turn.failed !== true) due = false;
          return found === wanted
            ? []
            : [
                `run ${String(index + 1)} ${seat} turn ${String(at + 1)}: ${String(found)}`,
              ];
        });
    }),
  );
  checks.check(
    "B. in each run, every seat's first message tells it once to read the playbook, and no later message does",
    text !== undefined && problems.length === 0,
    problems.join("; "),
  );
}
