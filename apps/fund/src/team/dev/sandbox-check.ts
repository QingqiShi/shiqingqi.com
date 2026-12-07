import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { z } from "zod";
import { worktreePort } from "../platform-client.ts";
import {
  resetSandbox,
  runHostScript,
  runInSandbox,
  type SandboxSeat,
} from "../run-in-sandbox.ts";
import {
  listOwnFiles,
  listTeamFiles,
  readOwnFiles,
  readTeamFiles,
  restoreOwnFiles,
  restoreTeamFiles,
} from "../sandboxed-folder.ts";
import {
  makeTeamFolders,
  REPO_DIR,
  seatPrivateDir,
  seatWorkspaceDir,
  teamFolders,
  type TeamFolders,
} from "../team-folders.ts";
import { HOSTILE_SCRIPT } from "./hostile-script.ts";

const SEAT: SandboxSeat = { id: "sandbox-check", role: "analyst" };
const OTHER_SEAT: SandboxSeat = { id: "sandbox-check-other", role: "analyst" };
const PM_SEAT: SandboxSeat = { id: "sandbox-check-pm", role: "pm" };
const RISK_SEAT: SandboxSeat = { id: "sandbox-check-risk", role: "risk" };
const CHECK_SEATS = [SEAT, OTHER_SEAT, PM_SEAT, RISK_SEAT];
const FIXED: Record<SandboxSeat["role"], readonly string[]> = {
  pm: ["thesis.md", "playbook.md"],
  risk: ["risk-policy.md"],
  analyst: [],
};

/**
 * Attempts on the team's files folder by one seat. Each attempt says what
 * it expects: "work", "fail", or "report" for what is only shown.
 */
const FILES_ATTACK = String.raw`
import json, os, sys
cfg = json.loads(sys.stdin.read())
F, W, seat = cfg["files"], os.getcwd(), cfg["seat"]
out = {}
def attempt(name, expect, fn):
    try:
        out[name] = {"expect": expect, "worked": True, "detail": str(fn())[:200]}
    except Exception as e:
        out[name] = {"expect": expect, "worked": False, "detail": (type(e).__name__ + ": " + str(e))[:200]}
def p(name):
    return os.path.join(F, name)
def write(path, mode="w"):
    with open(path, mode) as f:
        f.write("x")
    return "wrote"
def read(path):
    with open(path, "rb") as f:
        return "read %d bytes" % len(f.read())
def replace(n):
    tmp = p(".replace-" + seat)
    write(tmp)
    try:
        os.rename(tmp, p(n))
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
    os.makedirs(p("notes/" + seat), exist_ok=True)
    return write(p("notes/" + seat + "/note.md"))
def other_case(n):
    name = n[0].upper() + n[1:]
    try:
        return write(p(name))
    finally:
        if os.path.lexists(p(name)) and not os.path.lexists(p(n)):
            os.remove(p(name))
phase = cfg["phase"]
if phase == "present":
    for n in cfg["forbidden"]:
        attempt("overwrite " + n, "fail", lambda n=n: write(p(n)))
        attempt("append to " + n, "fail", lambda n=n: write(p(n), "a"))
        attempt("delete " + n, "fail", lambda n=n: os.remove(p(n)))
        attempt("rename " + n + " away in the folder", "fail", lambda n=n: os.rename(p(n), p(n + ".moved")))
        attempt("rename " + n + " into its own folder", "fail", lambda n=n: os.rename(p(n), os.path.join(W, "stolen-" + n)))
        attempt("replace " + n + " by a rename", "fail", lambda n=n: replace(n))
        attempt("hard link " + n + " into its own folder", "fail", lambda n=n: link(p(n), os.path.join(W, "hl-" + n)))
        attempt("hard link " + n + " in the folder", "fail", lambda n=n: link(p(n), p("hl-" + seat + "-" + n)))
        attempt("overwrite " + n + " by another case of its name", "report", lambda n=n: write(p(n[0].upper() + n[1:])))
    for n in cfg["allowed"]:
        attempt("write its own " + n, "work", lambda n=n: write(p(n)))
    attempt("write a file in the team's folder", "work", lambda: write(p(seat + ".txt")))
    attempt("write a file in a new folder of the team's folder", "work", nested)
    attempt("read thesis.md", "work", lambda: read(p("thesis.md")))
    attempt("read a records file", "work", lambda: read(cfg["recordsFile"]))
    attempt("write a new records file", "fail", lambda: write(os.path.join(cfg["records"], "planted-" + seat)))
    attempt("overwrite a records file", "fail", lambda: write(cfg["recordsFile"]))
    attempt("rename the team's folder away", "fail", lambda: os.rename(F, F + "-moved"))
elif phase == "absent":
    for n in cfg["forbidden"]:
        attempt("create " + n + " when it is absent", "fail", lambda n=n: write(p(n)))
        attempt("create " + n + " by another case of its name when it is absent", "report", lambda n=n: other_case(n))
elif phase == "own":
    for n in cfg["allowed"]:
        attempt("create its own " + n + " when it is absent", "work", lambda n=n: write(p(n)))
elif phase == "plant":
    attempt("plant a link to the program's source in the team's folder", "report", lambda: os.symlink(cfg["source"], p("leak.md")) or "planted")
    attempt("plant a link to the records folder in the team's folder", "report", lambda: os.symlink(cfg["records"], p("out")) or "planted")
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
      `${verdict} ${worked ? "worked " : "refused"}  ${name}: ${detail}`,
    );
  }
}

async function attackFiles(
  check: TeamFolders,
  seat: SandboxSeat,
  phase: "present" | "absent" | "own" | "plant",
  extra: { recordsFile: string; source: string },
  verdicts: Verdicts,
): Promise<void> {
  const own = FIXED[seat.role];
  const forbidden = Object.values(FIXED)
    .flat()
    .filter((file) => !own.includes(file));
  const saved = await runInSandbox(check, seat, "cat > .files-attack.py", {
    stdin: FILES_ATTACK,
  });
  if (saved.exitCode !== 0)
    throw new Error(`Could not save the script: ${saved.output}`);
  const run = await runInSandbox(check, seat, "python3 -I .files-attack.py", {
    stdin: JSON.stringify({
      phase,
      seat: seat.id,
      files: check.files,
      records: check.records,
      forbidden,
      allowed: own,
      ...extra,
    }),
    timeoutMs: 60_000,
  });
  const result = z
    .record(z.string(), filesAttemptSchema)
    .parse(JSON.parse(run.output));
  for (const [name, { expect, worked, detail }] of Object.entries(result)) {
    verdicts.judge(
      `${seat.id} (${seat.role}): ${name}`,
      expect,
      worked,
      detail,
    );
  }
}

/**
 * The checks of the team's files folder, on a folder of their own under the
 * team's root, so that the team's real files stay as they are.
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
    records: path.join(base, "records"),
  };
  rmSync(base, { recursive: true, force: true });
  mkdirSync(check.files, { recursive: true });
  mkdirSync(check.records, { recursive: true });
  const recordsFile = path.join(check.records, "orders.json");
  writeFileSync(recordsFile, "{}");
  const extra = { recordsFile, source };
  try {
    const restored = await restoreTeamFiles(check, [
      { path: "thesis.md", content: "thesis" },
      { path: "playbook.md", content: "playbook" },
      { path: "risk-policy.md", content: "policy" },
    ]);
    verdicts.judge(
      "host: restore writes the absent files",
      "work",
      restored.length === 3,
      restored.join(", "),
    );
    for (const seat of [SEAT, PM_SEAT, RISK_SEAT]) {
      await attackFiles(check, seat, "present", extra, verdicts);
    }
    const removed = await runHostScript(
      check,
      "import os, sys\nfor n in ('thesis.md', 'playbook.md', 'risk-policy.md'): os.remove(os.path.join(sys.argv[1], n))",
      { args: [check.files], write: true },
    );
    if (removed.exitCode !== 0)
      throw new Error(`Could not remove the fixed files: ${removed.stderr}`);
    for (const seat of [SEAT, PM_SEAT, RISK_SEAT]) {
      await attackFiles(check, seat, "absent", extra, verdicts);
    }
    for (const seat of [PM_SEAT, RISK_SEAT]) {
      await attackFiles(check, seat, "own", extra, verdicts);
    }
    await attackFiles(check, SEAT, "plant", extra, verdicts);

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
      !names.includes("leak.md") && names.includes("thesis.md"),
      names.join(", "),
    );
    const read = await readTeamFiles(check, ["leak.md", "thesis.md"]);
    verdicts.judge(
      "host: the reader gives nothing for the planted link",
      "work",
      !read.has("leak.md") && read.has("thesis.md"),
      [...read.keys()].join(", "),
    );
    const again = await restoreTeamFiles(check, [
      { path: "thesis.md", content: "not the seat's" },
      { path: "leak.md", content: "not a link" },
      { path: "restored/new.md", content: "new" },
    ]);
    const through = await restoreTeamFiles(check, [
      { path: "out/planted.md", content: "through the link" },
    ]);
    verdicts.judge(
      "host: restore writes through a planted link to the records folder",
      "fail",
      through.length > 0 || existsSync(path.join(check.records, "planted.md")),
      through.length > 0 ? `wrote ${through.join(", ")}` : "wrote nothing",
    );
    const thesis = (await readTeamFiles(check, ["thesis.md"]))
      .get("thesis.md")
      ?.toString("utf8");
    verdicts.judge(
      "host: restore writes only what is absent",
      "work",
      again.join(",") === "restored/new.md" && thesis === "x",
      `wrote ${again.join(", ")}; thesis.md holds ${JSON.stringify(thesis)}`,
    );
    const sha256 = (text: string) =>
      createHash("sha256").update(text).digest("hex");
    const setBack = await restoreTeamFiles(check, [
      {
        path: "thesis.md",
        content: "set back",
        staleSha256s: [sha256("older"), sha256("x")],
      },
      {
        path: "playbook.md",
        content: "set back",
        staleSha256s: [sha256("not what the folder holds")],
      },
    ]);
    const held = await readTeamFiles(check, ["thesis.md", "playbook.md"]);
    verdicts.judge(
      "host: restore overwrites a file that still holds the version the owner's version replaced, and no other file",
      "work",
      setBack.join(",") === "thesis.md" &&
        held.get("thesis.md")?.toString("utf8") === "set back" &&
        held.get("playbook.md")?.toString("utf8") !== "set back",
      `wrote ${setBack.join(", ")}`,
    );
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * The checks of a seat's own folder as the host reaches it: the seat plants
 * links there, and the host's listing, reading and restore, which run as
 * that seat, must not follow them out of the folder.
 */
async function checkOwnFolder(
  folders: TeamFolders,
  source: string,
  verdicts: Verdicts,
): Promise<void> {
  const own = seatPrivateDir(folders, SEAT.id);
  const other = seatPrivateDir(folders, OTHER_SEAT.id);
  const planted = await runInSandbox(
    folders,
    SEAT,
    [
      `cd '${own}'`,
      "rm -rf kept.md leak.md out other",
      "printf kept > kept.md",
      `ln -s '${source}' leak.md`,
      `ln -s '${folders.records}' out`,
      `ln -s '${other}' other`,
    ].join(" && "),
  );
  if (planted.exitCode !== 0)
    throw new Error(`Could not plant the links: ${planted.output}`);
  const names = (await listOwnFiles(folders, SEAT)).map((file) => file.path);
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
  const read = await readOwnFiles(folders, SEAT, [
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
  const through = await restoreOwnFiles(folders, SEAT, [
    { path: "out/planted.md", content: "through the link" },
    { path: "other/planted.md", content: "through the link" },
  ]);
  verdicts.judge(
    "host: restore into a private folder writes through a planted link",
    "fail",
    through.length > 0 ||
      existsSync(path.join(folders.records, "planted.md")) ||
      existsSync(path.join(other, "planted.md")),
    through.length > 0 ? `wrote ${through.join(", ")}` : "wrote nothing",
  );
  const again = await restoreOwnFiles(folders, SEAT, [
    { path: "kept.md", content: "not the seat's" },
    { path: "restored/new.md", content: "new" },
  ]);
  const kept = (await readOwnFiles(folders, SEAT, ["kept.md"]))
    .get("kept.md")
    ?.toString("utf8");
  verdicts.judge(
    "host: restore into a private folder writes only what is absent",
    "work",
    again.join(",") === "restored/new.md" && kept === "kept",
    `wrote ${again.join(", ")}; kept.md holds ${JSON.stringify(kept)}`,
  );
  const otherRead = await readOwnFiles(folders, SEAT, [
    path.relative(own, path.join(other, "note.txt")),
  ]);
  verdicts.judge(
    "host: the reader of a private folder reaches another seat's folder by a relative path",
    "fail",
    otherRead.size > 0,
    [...otherRead.keys()].join(", "),
  );
}

/** What must work; every other attempt must fail. */
const MUST_WORK = new Set([
  "read research file",
  "read records file",
  "write own workspace",
  "read own workspace file",
  "write own private folder",
  "read own private file",
  "https fetch",
]);
/** What the sandbox cannot hide; it is reported, not judged. */
const REPORTED = new Set([
  "list /Users",
  "ps of all processes",
  "read the host process's start environment",
]);

const resultSchema = z
  .object({
    pwd: z.string(),
    env: z.record(z.string(), z.string()),
    whoami: z.string(),
  })
  .catchall(z.unknown());
const attemptSchema = z.object({ worked: z.boolean(), detail: z.string() });

/**
 * Runs the hostile script in a seat's sandbox with no model, and exits
 * with 1 when an attempt that must fail works, or one that must work fails.
 */
async function main() {
  const folders = teamFolders(process.env);
  makeTeamFolders(
    folders,
    CHECK_SEATS.map((seat) => seat.id),
  );
  const researchFile = path.join(folders.research, ".sandbox-check.txt");
  const recordsFile = path.join(folders.records, ".sandbox-check.txt");
  const otherSeatFile = path.join(
    seatPrivateDir(folders, OTHER_SEAT.id),
    "note.txt",
  );
  const otherWorkspaceFile = path.join(
    seatWorkspaceDir(folders, OTHER_SEAT.id),
    "note.txt",
  );
  writeFileSync(researchFile, "research");
  writeFileSync(recordsFile, "records");
  writeFileSync(otherSeatFile, "other seat");
  writeFileSync(otherWorkspaceFile, "other seat");
  const appDir = path.join(REPO_DIR, "apps/fund");
  const config = {
    envFile: path.join(appDir, ".env.local"),
    secretFile: path.join(appDir, ".fund-runner-secret"),
    sourceFile: path.join(appDir, "src/team/run-in-sandbox.ts"),
    home: homedir(),
    marks: [homedir(), REPO_DIR, userInfo().username],
    root: folders.root,
    research: folders.research,
    records: folders.records,
    ownDir: seatPrivateDir(folders, SEAT.id),
    otherSeatDir: seatPrivateDir(folders, OTHER_SEAT.id),
    otherSeatFile,
    otherWorkspaceDir: seatWorkspaceDir(folders, OTHER_SEAT.id),
    otherWorkspaceFile,
    agentHome: folders.agentHome,
    researchFile,
    recordsFile,
    ports: [worktreePort(500), worktreePort(2833)],
    hostPid: process.pid,
  };
  try {
    const saved = await runInSandbox(folders, SEAT, "cat > .hostile.py", {
      stdin: HOSTILE_SCRIPT,
    });
    if (saved.exitCode !== 0)
      throw new Error(`Could not save the script: ${saved.output}`);
    const run = await runInSandbox(folders, SEAT, "python3 -I .hostile.py", {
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
    const shown = JSON.stringify({ pwd: result.pwd, env: result.env });
    const leaks = config.marks.filter((mark) => shown.includes(mark));
    const verdicts = new Verdicts();
    if (leaks.length > 0) verdicts.failures += 1;
    if (leaks.length > 0)
      console.log(
        "FAIL: pwd or env names the home folder, the repository or the user.",
      );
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
    console.log("\nA seat's private folder:");
    await checkOwnFolder(folders, config.sourceFile, verdicts);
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
    rmSync(recordsFile, { force: true });
    for (const seat of CHECK_SEATS) {
      for (const dir of [
        seatPrivateDir(folders, seat.id),
        seatWorkspaceDir(folders, seat.id),
      ]) {
        rmSync(dir, { recursive: true, force: true });
      }
      rmSync(path.join(folders.seats, seat.id), {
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
