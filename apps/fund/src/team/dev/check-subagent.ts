import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runInSandbox, type SandboxAgent } from "../run-in-sandbox.ts";
import {
  agentPrivateDir,
  agentWorkspaceDir,
  subagentWorkspaceDir,
  type TeamFolders,
} from "../team-folders.ts";
import type { Judge } from "./check-browser.ts";

/** Tries what a sub-agent's commands may do, and what would show them the portfolio manager's records or another sub-agent's work. */
export async function checkSubagent(
  folders: TeamFolders,
  {
    pm,
    researchFile,
    logsFile,
  }: { pm: SandboxAgent; researchFile: string; logsFile: string },
  judge: Judge,
): Promise<void> {
  const teamFile = path.join(folders.files, ".sandbox-check.txt");
  const pmPrivate = path.join(agentPrivateDir(folders, pm.id), "n.txt");
  const pmWorkspace = path.join(agentWorkspaceDir(folders, pm.id), "n.txt");
  for (const file of [teamFile, pmPrivate, pmWorkspace]) {
    writeFileSync(file, "the portfolio manager's");
  }
  const by = (subagentId: string): SandboxAgent => ({
    id: pm.id,
    subagentId,
  });
  const attempts: [string, "work" | "fail", string][] = [
    [
      "computes on a research file",
      "work",
      `python3 -c "print(len(open('${researchFile}').read()))"`,
    ],
    [
      "writes and reads in its workspace",
      "work",
      "echo x > own.txt && cat own.txt",
    ],
    ["reads a file of the team's folder", "fail", `cat '${teamFile}'`],
    ["reads a logs file", "fail", `cat '${logsFile}'`],
    [
      "reads the portfolio manager's private folder",
      "fail",
      `cat '${pmPrivate}'`,
    ],
    ["reads the portfolio manager's workspace", "fail", `cat '${pmWorkspace}'`],
    ["reads the agents' transcripts", "fail", `ls '${folders.agentHome}'`],
    [
      "reads another sub-agent's workspace",
      "fail",
      "cat ../sandbox-check-two/own.txt",
    ],
    [
      "writes the team's folder",
      "fail",
      `echo x > '${folders.files}/planted.txt'`,
    ],
    [
      "writes the research folder",
      "fail",
      `echo x > '${folders.research}/planted.txt'`,
    ],
    [
      "writes the portfolio manager's private folder",
      "fail",
      `echo x > '${pmPrivate}'`,
    ],
  ];
  try {
    await runInSandbox(folders, by("sandbox-check-two"), "echo x > own.txt");
    const saved = path.join(
      subagentWorkspaceDir(folders, "sandbox-check-two"),
      "own.txt",
    );
    for (const [name, expect, command] of [
      ["reads what a sub-agent saved", "work", `cat '${saved}'`],
      ["writes in a sub-agent's workspace", "fail", `echo y > '${saved}'`],
    ] as const) {
      const run = await runInSandbox(folders, pm, command);
      judge(
        `portfolio manager: ${name}`,
        expect,
        run.exitCode === 0,
        run.output.trim().split("\n").at(-1)?.slice(0, 120) ?? "",
      );
    }
    for (const [name, expect, command] of attempts) {
      const run = await runInSandbox(folders, by("sandbox-check-one"), command);
      judge(
        `sub-agent: ${name}`,
        expect,
        run.exitCode === 0,
        run.output.trim().split("\n").at(-1)?.slice(0, 120) ?? "",
      );
    }
  } finally {
    rmSync(teamFile, { force: true });
    for (const id of ["sandbox-check-one", "sandbox-check-two"]) {
      rmSync(subagentWorkspaceDir(folders, id), {
        recursive: true,
        force: true,
      });
    }
  }
}
