import { PLAYBOOK_PATH } from "#src/fund/files/check-file-path.ts";
import { playbookLine } from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import { filesSchema, type Received } from "./check-message-log.ts";
import { count, type Checks } from "./checks.ts";

/**
 * Checks that in each runner process, every agent's first message contains
 * the playbook line once, and no later message contains it. When a turn
 * fails, the agent gets its first message again.
 */
export async function checkPlaybook({
  server,
  pmId,
  folders,
  processes,
  checks,
}: {
  server: ServerClient;
  pmId: string;
  folders: TeamFolders;
  processes: readonly (readonly Received[])[];
  checks: Checks;
}): Promise<void> {
  const text = filesSchema
    .parse(await server.must("read_all_files", {}, pmId))
    .files.find((file) => file.path === PLAYBOOK_PATH)?.content;
  const block = playbookLine(folders.files);
  const problems = processes.flatMap((turns, index) =>
    [...new Set(turns.map((turn) => turn.agent))].flatMap((agent) => {
      let due = true;
      return turns
        .filter((turn) => turn.agent === agent)
        .flatMap((turn, at) => {
          const found = count(turn.prompt, block);
          const wanted = due ? 1 : 0;
          if (turn.failed !== true) due = false;
          return found === wanted
            ? []
            : [
                `runner process ${String(index + 1)} ${agent} turn ${String(at + 1)}: ${String(found)}`,
              ];
        });
    }),
  );
  checks.check(
    "B. in each runner process, every agent's first message tells it once to read the playbook, and no later message does",
    text !== undefined && problems.length === 0,
    problems.join("; "),
  );
}
