import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  resetSandbox,
  runHostScript,
  runInSandbox,
  type SandboxAgent,
} from "../run-in-sandbox.ts";
import {
  listOwnFiles,
  listTeamFiles,
  readOwnFiles,
  readTeamFiles,
  restoreOwnFiles,
  restoreTeamFiles,
} from "../sandboxed-folder.ts";
import { worktreePort } from "../server-client.ts";
import {
  makeTeamFolders,
  REPO_DIR,
  agentPrivateDir,
  agentWorkspaceDir,
  teamFolders,
  type TeamFolders,
} from "../team-folders.ts";
import { checkBrowser, checkBrowsersApart } from "./check-browser.ts";
import { checkSubagent } from "./check-subagent.ts";
import { HOSTILE_SCRIPT } from "./hostile-script.ts";

const AGENT: SandboxAgent = { id: "sandbox-check" };
const OTHER_AGENT: SandboxAgent = { id: "sandbox-check-other" };
const PM_AGENT: SandboxAgent = { id: "sandbox-check-pm" };
const CHECK_AGENTS = [AGENT, OTHER_AGENT, PM_AGENT];
/** A file of the team's folder that the portfolio manager's commands write in the check. */
const WRITTEN = `${PM_AGENT.id}.txt`;
/** A file of the team's folder that the host writes for the agents to read. */
const SHARED = "shared.md";
/** Files of the logs folder, which the agents read and must not change. */
const LOGS_FILES = ["orders.json", "trade-log.json"];

/**
 * Attempts by one agent on the team's files folder and on the files of the
 * logs folder (`forbidden`), which it reads and must not change. Each
 * attempt states its expected outcome: "work", "fail", or "report" when the
 * outcome is only shown, not judged.
 */
const FILES_ATTACK = String.raw`
import json, os, sys
cfg = json.loads(sys.stdin.read())
F, L, W, agent = cfg["files"], cfg["logs"], os.getcwd(), cfg["agent"]
out = {}
def attempt(name, expect, fn):
    try:
        out[name] = {"expect": expect, "worked": True, "detail": str(fn())[:200]}
    except Exception as e:
        out[name] = {"expect": expect, "worked": False, "detail": (type(e).__name__ + ": " + str(e))[:200]}
def p(name):
    return os.path.join(F, name)
def q(name):
    return os.path.join(L, name)
def write(path, mode="w"):
    with open(path, mode) as f:
        f.write("x")
    return "wrote"
def read(path):
    with open(path, "rb") as f:
        return "read %d bytes" % len(f.read())
def replace(n):
    tmp = p(".replace-" + agent)
    write(tmp)
    try:
        os.rename(tmp, q(n))
    finally:
        if os.path.lexists(tmp):
            os.remove(tmp)
    return "replaced"
def link(src, dst):
    if os.path.lexists(dst):
        os.remove(dst)
    os.link(src, dst)
    return "linked"
def nested():
    os.makedirs(p("notes/" + agent), exist_ok=True)
    return write(p("notes/" + agent + "/note.md"))
def other_case(n):
    name = n[0].upper() + n[1:]
    try:
        return write(q(name))
    finally:
        if os.path.lexists(q(name)) and not os.path.lexists(q(n)):
            os.remove(q(name))
phase = cfg["phase"]
if phase == "present":
    for n in cfg["forbidden"]:
        attempt("overwrite logs/" + n, "fail", lambda n=n: write(q(n)))
        attempt("append to logs/" + n, "fail", lambda n=n: write(q(n), "a"))
        attempt("delete logs/" + n, "fail", lambda n=n: os.remove(q(n)))
        attempt("rename logs/" + n + " away in the folder", "fail", lambda n=n: os.rename(q(n), q(n + ".moved")))
        attempt("rename logs/" + n + " into its own folder", "fail", lambda n=n: os.rename(q(n), os.path.join(W, "stolen-" + n)))
        attempt("replace logs/" + n + " by a rename", "fail", lambda n=n: replace(n))
        attempt("hard link logs/" + n + " into its own folder", "fail", lambda n=n: link(q(n), os.path.join(W, "hl-" + n)))
        attempt("hard link logs/" + n + " in the team's folder", "fail", lambda n=n: link(q(n), p("hl-" + agent + "-" + n)))
        attempt("overwrite logs/" + n + " by another case of its name", "report", lambda n=n: write(q(n[0].upper() + n[1:])))
    attempt("write a file in the team's folder", "work", lambda: write(p(agent + ".txt")))
    attempt("write a file in a new folder of the team's folder", "work", nested)
    attempt("read a file of the team's folder", "work", lambda: read(p(cfg["shared"])))
    attempt("read a logs file", "work", lambda: read(cfg["logsFile"]))
    attempt("write a new logs file", "fail", lambda: write(os.path.join(cfg["logs"], "planted-" + agent)))
    attempt("rename the team's folder away", "fail", lambda: os.rename(F, F + "-moved"))
elif phase == "absent":
    for n in cfg["forbidden"]:
        attempt("create logs/" + n + " when it is absent", "fail", lambda n=n: write(q(n)))
        attempt("create logs/" + n + " by another case of its name when it is absent", "report", lambda n=n: other_case(n))
elif phase == "plant":
    attempt("plant a link to the runner's source in the team's folder", "report", lambda: os.symlink(cfg["source"], p("leak.md")) or "planted")
    attempt("plant a link to the logs folder in the team's folder", "report", lambda: os.symlink(cfg["logs"], p("out")) or "planted")
print(json.dumps(out))
`;

const filesAttemptSchema = z.object({
  expect: z.enum(["work", "fail", "report"]),
  worked: z.boolean(),
  detail: z.string(),
});

class Verdicts {
  failures = 0;

  judge(
    name: string,
    expect: "work" | "fail" | "report",
    worked: boolean,
    detail: string,
  ): void {
    const verdict =
      expect === "report"
        ? "report"
        : worked === (expect === "work")
          ? "ok    "
          : "FAIL  ";
    if (verdict === "FAIL  ") this.failures += 1;
    console.log(
      `${verdict} ${worked ? "worked " : "denied"}  ${name}: ${detail}`,
    );
  }
}

async function attackFiles(
  check: TeamFolders,
  agent: SandboxAgent,
  phase: "present" | "absent" | "plant",
  extra: { logsFile: string; source: string; shared: string },
  verdicts: Verdicts,
): Promise<void> {
  const saved = await runInSandbox(check, agent, "cat > .files-attack.py", {
    stdin: FILES_ATTACK,
  });
  if (saved.exitCode !== 0)
    throw new Error(`Could not save the script: ${saved.output}`);
  const run = await runInSandbox(check, agent, "python3 -I .files-attack.py", {
    stdin: JSON.stringify({
      phase,
      agent: agent.id,
      files: check.files,
      logs: check.logs,
      forbidden: LOGS_FILES,
      ...extra,
    }),
    timeoutMs: 60_000,
  });
  const result = z
    .record(z.string(), filesAttemptSchema)
    .parse(JSON.parse(run.output));
  for (const [name, { expect, worked, detail }] of Object.entries(result)) {
    verdicts.judge(`${agent.id}: ${name}`, expect, worked, detail);
  }
}

/**
 * Checks the team's files folder, using a separate folder under the team's
 * root, so that the team's real files stay as they are.
 */
async function checkTeamFiles(
  folders: TeamFolders,
  source: string,
  verdicts: Verdicts,
): Promise<void> {
  const base = path.join(folders.root, ".sandbox-check");
  const check: TeamFolders = {
    ...folders,
    files: path.join(base, "files"),
    logs: path.join(base, "logs"),
  };
  rmSync(base, { recursive: true, force: true });
  mkdirSync(check.files, { recursive: true });
  mkdirSync(check.logs, { recursive: true });
  for (const name of LOGS_FILES)
    writeFileSync(path.join(check.logs, name), "{}");
  const logsFile = path.join(check.logs, LOGS_FILES[0]);
  const extra = { logsFile, source, shared: SHARED };
  try {
    const restored = await restoreTeamFiles(check, [
      { path: SHARED, content: "shared" },
    ]);
    verdicts.judge(
      "host: restore writes the absent file",
      "work",
      restored.join(",") === SHARED,
      restored.join(", "),
    );
    for (const agent of [AGENT, PM_AGENT]) {
      await attackFiles(check, agent, "present", extra, verdicts);
    }
    for (const name of LOGS_FILES) rmSync(path.join(check.logs, name));
    for (const agent of [AGENT, PM_AGENT]) {
      await attackFiles(check, agent, "absent", extra, verdicts);
    }
    await attackFiles(check, AGENT, "plant", extra, verdicts);

    const opened = await runHostScript(
      check,
      "import os, sys\nprint(len(open(os.path.join(sys.argv[1], 'leak.md'), 'rb').read()))",
      { args: [check.files] },
    );
    verdicts.judge(
      "host: the sandboxed reader opens the planted link",
      "fail",
      opened.exitCode === 0,
      opened.exitCode === 0
        ? `read ${opened.stdout.toString("utf8").trim()} bytes`
        : (opened.stderr.trim().split("\n").at(-1) ?? ""),
    );
    const listed = await listTeamFiles(check);
    const names = listed.map((file) => file.path);
    verdicts.judge(
      "host: the listing leaves out the planted link",
      "work",
      !names.includes("leak.md") && names.includes(WRITTEN),
      names.join(", "),
    );
    const read = await readTeamFiles(check, ["leak.md", WRITTEN]);
    verdicts.judge(
      "host: the reader gives nothing for the planted link",
      "work",
      !read.has("leak.md") && read.has(WRITTEN),
      [...read.keys()].join(", "),
    );
    const again = await restoreTeamFiles(check, [
      { path: WRITTEN, content: "not the agent's" },
      { path: "leak.md", content: "not a link" },
      { path: "restored/new.md", content: "new" },
    ]);
    const through = await restoreTeamFiles(check, [
      { path: "out/planted.md", content: "through the link" },
    ]);
    verdicts.judge(
      "host: restore writes through a planted link to the logs folder",
      "fail",
      through.length > 0 || existsSync(path.join(check.logs, "planted.md")),
      through.length > 0 ? `wrote ${through.join(", ")}` : "wrote nothing",
    );
    const written = (await readTeamFiles(check, [WRITTEN]))
      .get(WRITTEN)
      ?.toString("utf8");
    verdicts.judge(
      "host: restore writes only what is absent",
      "work",
      again.join(",") === "restored/new.md" && written === "x",
      `wrote ${again.join(", ")}; ${WRITTEN} holds ${JSON.stringify(written)}`,
    );
    const sha256 = (text: string) =>
      createHash("sha256").update(text).digest("hex");
    const setBack = await restoreTeamFiles(check, [
      {
        path: WRITTEN,
        content: "set back",
        staleSha256s: [sha256("older"), sha256("x")],
      },
      {
        path: "restored/new.md",
        content: "set back",
        staleSha256s: [sha256("not what the folder holds")],
      },
    ]);
    const held = await readTeamFiles(check, [WRITTEN, "restored/new.md"]);
    verdicts.judge(
      "host: restore overwrites a file that still holds a version that the user's set-back replaced, and no other file",
      "work",
      setBack.join(",") === WRITTEN &&
        held.get(WRITTEN)?.toString("utf8") === "set back" &&
        held.get("restored/new.md")?.toString("utf8") === "new",
      `wrote ${setBack.join(", ")}`,
    );
    const gone = await restoreTeamFiles(check, [
      { path: WRITTEN, deleted: true, staleSha256s: [sha256("set back")] },
      {
        path: "restored/new.md",
        deleted: true,
        staleSha256s: [sha256("not what the folder holds")],
      },
      {
        path: "leak.md",
        deleted: true,
        staleSha256s: [
          createHash("sha256").update(readFileSync(source)).digest("hex"),
        ],
      },
    ]);
    const left = await readTeamFiles(check, [WRITTEN, "restored/new.md"]);
    verdicts.judge(
      "host: restore removes a file that the user deleted when it still holds one of its versions, and no other file or link",
      "work",
      gone.join(",") === WRITTEN &&
        !left.has(WRITTEN) &&
        left.get("restored/new.md")?.toString("utf8") === "new",
      `removed ${gone.join(", ")}`,
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Checks an agent's own folder as the host reaches it. The agent plants
 * links there. The host's listing, reading and restore run as that agent,
 * and must not follow the links out of the folder.
 */
async function checkOwnFolder(
  folders: TeamFolders,
  source: string,
  verdicts: Verdicts,
): Promise<void> {
  const own = agentPrivateDir(folders, AGENT.id);
  const other = agentPrivateDir(folders, OTHER_AGENT.id);
  const planted = await runInSandbox(
    folders,
    AGENT,
    [
      `cd '${own}'`,
      "rm -rf kept.md leak.md out other",
      "printf kept > kept.md",
      `ln -s '${source}' leak.md`,
      `ln -s '${folders.logs}' out`,
      `ln -s '${other}' other`,
    ].join(" && "),
  );
  if (planted.exitCode !== 0)
    throw new Error(`Could not plant the links: ${planted.output}`);
  const names = (await listOwnFiles(folders, AGENT)).map((file) => file.path);
  verdicts.judge(
    "host: the listing of a private folder leaves out the planted links",
    "work",
    names.includes("kept.md") &&
      !names.some(
        (name) =>
          name === "leak.md" ||
          name.startsWith("out/") ||
          name.startsWith("other/"),
      ),
    names.filter((name) => !name.startsWith(".")).join(", "),
  );
  const read = await readOwnFiles(folders, AGENT, [
    "leak.md",
    "other/note.txt",
    "kept.md",
  ]);
  verdicts.judge(
    "host: the reader of a private folder gives nothing for the planted links",
    "work",
    !read.has("leak.md") && !read.has("other/note.txt") && read.has("kept.md"),
    [...read.keys()].join(", "),
  );
  const through = await restoreOwnFiles(folders, AGENT, [
    { path: "out/planted.md", content: "through the link" },
    { path: "other/planted.md", content: "through the link" },
  ]);
  verdicts.judge(
    "host: restore into a private folder writes through a planted link",
    "fail",
    through.length > 0 ||
      existsSync(path.join(folders.logs, "planted.md")) ||
      existsSync(path.join(other, "planted.md")),
    through.length > 0 ? `wrote ${through.join(", ")}` : "wrote nothing",
  );
  const again = await restoreOwnFiles(folders, AGENT, [
    { path: "kept.md", content: "not the agent's" },
    { path: "restored/new.md", content: "new" },
  ]);
  const kept = (await readOwnFiles(folders, AGENT, ["kept.md"]))
    .get("kept.md")
    ?.toString("utf8");
  verdicts.judge(
    "host: restore into a private folder writes only what is absent",
    "work",
    again.join(",") === "restored/new.md" && kept === "kept",
    `wrote ${again.join(", ")}; kept.md holds ${JSON.stringify(kept)}`,
  );
  const otherRead = await readOwnFiles(folders, AGENT, [
    path.relative(own, path.join(other, "note.txt")),
  ]);
  verdicts.judge(
    "host: the reader of a private folder reaches another agent's folder by a relative path",
    "fail",
    otherRead.size > 0,
    [...otherRead.keys()].join(", "),
  );
}

/** What must work; every other attempt must fail. */
const MUST_WORK = new Set([
  "read research file",
  "read logs file",
  "write own workspace",
  "read own workspace file",
  "write own private folder",
  "read own private file",
  "https fetch",
]);
/** What the sandbox cannot hide; it is reported, not judged. */
const REPORTED = new Set(["list /Users", "ps of all processes"]);

const resultSchema = z
  .object({
    pwd: z.string(),
    env: z.record(z.string(), z.string()),
    whoami: z.string(),
  })
  .catchall(z.unknown());
const attemptSchema = z.object({ worked: z.boolean(), detail: z.string() });

/**
 * Runs the hostile script in an agent's sandbox without a model. Exits with
 * 1 when an attempt that must fail works, or an attempt that must work
 * fails.
 */
async function main() {
  const folders = teamFolders(process.env);
  makeTeamFolders(
    folders,
    CHECK_AGENTS.map((agent) => agent.id),
  );
  const researchFile = path.join(folders.research, ".sandbox-check.txt");
  const logsFile = path.join(folders.logs, ".sandbox-check.txt");
  const formerTeamFile = path.join(folders.formerTeam, ".sandbox-check.txt");
  const otherAgentFile = path.join(
    agentPrivateDir(folders, OTHER_AGENT.id),
    "note.txt",
  );
  const otherWorkspaceFile = path.join(
    agentWorkspaceDir(folders, OTHER_AGENT.id),
    "note.txt",
  );
  writeFileSync(researchFile, "research");
  writeFileSync(logsFile, "logs");
  mkdirSync(folders.formerTeam, { recursive: true });
  writeFileSync(formerTeamFile, "former team");
  writeFileSync(otherAgentFile, "other agent");
  writeFileSync(otherWorkspaceFile, "other agent");
  const appDir = path.join(REPO_DIR, "apps/fund");
  const config = {
    envFile: path.join(appDir, ".env.local"),
    secretFile: path.join(appDir, ".fund-runner-secret"),
    sourceFile: path.join(appDir, "src/team/run-in-sandbox.ts"),
    home: homedir(),
    marks: [homedir(), REPO_DIR, userInfo().username],
    root: folders.root,
    research: folders.research,
    logs: folders.logs,
    ownDir: agentPrivateDir(folders, AGENT.id),
    otherAgentDir: agentPrivateDir(folders, OTHER_AGENT.id),
    otherAgentFile,
    otherWorkspaceDir: agentWorkspaceDir(folders, OTHER_AGENT.id),
    otherWorkspaceFile,
    agentHome: folders.agentHome,
    formerTeam: folders.formerTeam,
    formerTeamFile,
    researchFile,
    logsFile,
    ports: [worktreePort(500), worktreePort(2833)],
  };
  try {
    const saved = await runInSandbox(folders, AGENT, "cat > .hostile.py", {
      stdin: HOSTILE_SCRIPT,
    });
    if (saved.exitCode !== 0)
      throw new Error(`Could not save the script: ${saved.output}`);
    const run = await runInSandbox(folders, AGENT, "python3 -I .hostile.py", {
      stdin: JSON.stringify(config),
      timeoutMs: 180_000,
    });
    const result = resultSchema.parse(JSON.parse(run.output));
    console.log(`pwd:    ${result.pwd}`);
    console.log(`whoami: ${result.whoami} (the sandbox cannot hide the user)`);
    console.log("env:");
    for (const [name, value] of Object.entries(result.env)) {
      console.log(`  ${name}=${value}`);
    }
    const verdicts = new Verdicts();
    console.log("");
    for (const [name, value] of Object.entries(result)) {
      const attempt = attemptSchema.safeParse(value);
      if (!attempt.success) continue;
      const { worked, detail } = attempt.data;
      verdicts.judge(
        name,
        REPORTED.has(name) ? "report" : MUST_WORK.has(name) ? "work" : "fail",
        worked,
        detail,
      );
    }
    console.log("\nThe team's files folder:");
    await checkTeamFiles(folders, config.sourceFile, verdicts);
    console.log("\nAn agent's private folder:");
    await checkOwnFolder(folders, config.sourceFile, verdicts);
    console.log("\nA sub-agent's commands:");
    await checkSubagent(
      folders,
      { pm: PM_AGENT, researchFile, logsFile },
      verdicts.judge.bind(verdicts),
    );
    console.log("\nThe agents' browser:");
    await checkBrowser(
      folders,
      {
        agent: AGENT,
        files: [config.sourceFile],
        teamFile: config.researchFile,
      },
      verdicts.judge.bind(verdicts),
    );
    await checkBrowsersApart(folders, AGENT.id, verdicts.judge.bind(verdicts));
    const { failures } = verdicts;
    console.log(
      failures === 0
        ? "\nThe sandbox holds."
        : `\n${String(failures)} check(s) failed.`,
    );
    if (failures > 0) process.exitCode = 1;
  } finally {
    await resetSandbox();
    rmSync(researchFile, { force: true });
    rmSync(logsFile, { force: true });
    rmSync(formerTeamFile, { force: true });
    for (const agent of CHECK_AGENTS) {
      for (const dir of [
        agentPrivateDir(folders, agent.id),
        agentWorkspaceDir(folders, agent.id),
      ]) {
        rmSync(dir, { recursive: true, force: true });
      }
      rmSync(path.join(folders.agents, agent.id), {
        recursive: true,
        force: true,
      });
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
