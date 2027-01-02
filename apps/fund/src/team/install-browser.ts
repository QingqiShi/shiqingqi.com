import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  constants,
  copyFileSync,
  cpSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import type { TeamFolders } from "./team-folders.ts";

/** The command of the agents' browser, which is Playwright's own. */
export const BROWSER_COMMAND = "playwright-cli";

const CHROME_APP = "/Applications/Google Chrome.app";
const CHROME = `${CHROME_APP}/Contents/MacOS/Google Chrome`;

const PLAYWRIGHT_DIR = path.dirname(
  createRequire(import.meta.url).resolve("playwright-core/package.json"),
);

export interface SandboxProxy {
  server: string;
  username: string;
  password: string;
}

/** The program and its settings. Every agent reads them, and only the runner writes them. */
function programDir(folders: TeamFolders): string {
  return path.join(folders.browser, "program");
}

function configFile(folders: TeamFolders): string {
  return path.join(programDir(folders), "config.json");
}

/**
 * The folder for what the browser of one agent keeps while it runs. Its name
 * is short because macOS allows a socket's path only 103 bytes.
 */
function runningDir(folders: TeamFolders, home: string): string {
  return path.join(folders.browser, browserName(home));
}

function browserName(home: string): string {
  return createHash("sha256").update(home).digest("hex").slice(0, 8);
}

/**
 * Puts the browser's program where the sandbox can read it, because it
 * cannot read the repository or the home folder, where Node is.
 */
export function installBrowser(
  folders: TeamFolders,
  proxy: SandboxProxy,
): void {
  const program = programDir(folders);
  rmSync(folders.browser, { recursive: true, force: true });
  mkdirSync(path.join(program, "bin"), { recursive: true });
  const node = path.join(program, "node");
  copyFileSync(process.execPath, node, constants.COPYFILE_FICLONE);
  const playwright = path.join(program, "playwright-core");
  cpSync(PLAYWRIGHT_DIR, playwright, {
    recursive: true,
    dereference: true,
    mode: constants.COPYFILE_FICLONE,
  });
  const command = path.join(program, "bin", BROWSER_COMMAND);
  writeFileSync(
    command,
    `#!/bin/bash\nexport TMPDIR="$MAC_CHROMIUM_TMPDIR"\nexec "${node}" "${playwright}/cli.js" cli "$@"\n`,
  );
  chmodSync(command, 0o755);
  writeFileSync(
    configFile(folders),
    JSON.stringify({
      browser: {
        browserName: "chromium",
        isolated: true,
        launchOptions: {
          // Many sites refuse a browser without a window.
          channel: "chrome",
          headless: false,
          timeout: 20_000,
          ignoreDefaultArgs: ["--enable-automation"],
          // macOS does not let Chrome start its own sandbox inside another one. `browserRules` closes its processes in instead.
          chromiumSandbox: false,
          proxy,
          args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
        },
        contextOptions: {
          viewport: null,
          locale: "en-US",
          serviceWorkers: "block",
        },
      },
      outputMaxSize: 200_000_000,
    }),
  );
}

/** The shell lines for an agent's command when the browser could not be installed: the browser's command says why. */
export function browserMissing(reason: string): string[] {
  return [
    `${BROWSER_COMMAND}() { cat >&2 <<'END_OF_REASON'\nThe browser is not available: ${reason}\nEND_OF_REASON\nreturn 1; }`,
  ];
}

/** Makes the folder of an agent's browser, and gives the shell lines that let the agent's command run it. */
export function browserSetup(folders: TeamFolders, home: string): string[] {
  const running = runningDir(folders, home);
  mkdirSync(running, { recursive: true });
  return [
    `export PATH="${programDir(folders)}/bin:$PATH"`,
    `export PLAYWRIGHT_MCP_CONFIG="${configFile(folders)}"`,
    `export PLAYWRIGHT_MCP_OUTPUT_DIR="${home}/.playwright-cli"`,
    `export PWTEST_SOCKETS_DIR="${running}" MAC_CHROMIUM_TMPDIR="${running}"`,
    `export CFFIXED_USER_HOME="${running}"`,
    `export PLAYWRIGHT_CLI_SESSION="${browserName(home)}"`,
  ];
}

/** The folders of the browser that a command of the agent reads and writes. */
export function browserFolders(
  folders: TeamFolders,
  home: string,
): { read: string[]; write: string[] } {
  const running = runningDir(folders, home);
  return { read: [programDir(folders), running], write: [running] };
}

/**
 * The lines of the macOS sandbox profile that let Chrome run inside an
 * agent's sandbox. The sandbox library has no option for them.
 *
 * Chrome runs without its own sandbox, so a page that breaks out of it
 * could do what Chrome's processes can. They therefore get less than the
 * agent's commands: they start no other program and reach no file of the
 * team except the browser's own folder.
 */
export function browserRules(folders: TeamFolders, home: string): string {
  const running = runningDir(folders, home);
  const names = [
    "com.google.Chrome.MachPortRendezvousServer.",
    "org.chromium.crashpad.child_port_handshake.",
  ]
    .map((name) => `(global-name-prefix "${name}")`)
    .join(" ");
  return `
(allow system-socket (socket-domain AF_UNIX))
(allow network-bind (local unix-socket (subpath "${running}")))
(allow network-outbound (remote unix-socket (subpath "${running}")))
(with-filter (process-path-prefix "${CHROME_APP}/")
  (allow mach-register ${names})
  (allow mach-lookup ${names})
  (allow sysctl-read)
  (deny sysctl-read (sysctl-name-prefix "kern.proc"))
  (deny process-exec*)
  (allow process-exec* (subpath "${CHROME_APP}"))
  (deny file-read* file-write* (subpath "${folders.root}"))
  (allow file-read* file-write* (subpath "${running}"))
  (allow file-read-metadata (vnode-type DIRECTORY)))
(with-filter (process-path "${CHROME}")
  (allow mach-lookup (global-name "com.apple.windowserver.active")))
`;
}

const run = promisify(execFile);

/**
 * Closes the browser of the agent whose commands start in `home`, or every
 * browser of the team. Chrome has the path of the browser's folder in its
 * arguments, and the process that serves the commands has its name.
 */
export async function closeBrowsers(
  folders: TeamFolders,
  home?: string,
): Promise<void> {
  const pattern =
    home === undefined
      ? `${folders.browser}/`
      : `${runningDir(folders, home)}/|cliDaemon.js ${browserName(home)}`;
  await run("/usr/bin/pkill", ["-KILL", "-f", pattern]).catch(() => {
    // pkill fails when no process matches.
  });
  if (home !== undefined) {
    rmSync(runningDir(folders, home), { recursive: true, force: true });
  }
}
