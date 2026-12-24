import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { McpStdioServerConfig } from "@anthropic-ai/claude-agent-sdk";
import { sandboxProxy } from "./run-in-sandbox.ts";
import type { TeamFolders } from "./team-folders.ts";

/** The MCP server of each agent's browser, by who uses it. Each sub-agent at work starts its own, so that no two ever share a page. */
export const BROWSER_SERVERS = {
  pm: "browser",
  researcher: "researcher-browser",
  "bear-case": "bear-case-browser",
} as const;

/** What an agent with a browser is told about reading pages. Only an agent with a shell can open a file that it downloads. */
export function browserNote({ shell }: { shell: boolean }): string {
  return [
    "You read web pages in Chrome, with the browser tools.",
    "After browser_navigate, browser_evaluate with `() => document.body.innerText` gives the page's text, which is several times shorter than a snapshot. Use browser_find or browser_snapshot to find what to click.",
    shell
      ? "A PDF gives no text in the browser, so download it: open it, then call browser_evaluate with `() => { const a = document.createElement('a'); a.href = location.href; a.download = ''; document.body.append(a); a.click(); }`. The answer names the saved file, which your code can read."
      : "A PDF shows only in pictures: open one page of it with browser_tabs in a new tab, with `#page=2&view=Fit&toolbar=0&navpanes=0` after its address, and take a screenshot.",
    "Some sites refuse this browser. Then look for the same facts in another source.",
  ].join(" ");
}

/** The tools of Playwright MCP that an agent may call. */
const ALLOWED = [
  "browser_navigate",
  "browser_navigate_back",
  "browser_snapshot",
  "browser_find",
  "browser_click",
  "browser_hover",
  "browser_drag",
  "browser_type",
  "browser_fill_form",
  "browser_press_key",
  "browser_select_option",
  "browser_wait_for",
  "browser_handle_dialog",
  "browser_tabs",
  "browser_take_screenshot",
  "browser_evaluate",
  "browser_network_requests",
  "browser_network_request",
  "browser_close",
];

/**
 * The other tools of Playwright MCP. `browser_run_code_unsafe` runs code in
 * the server's own process, which is outside the sandbox. Two send files of
 * this machine to a page. The rest are for people who build web pages.
 */
const WITHHELD = [
  "browser_run_code_unsafe",
  "browser_file_upload",
  "browser_drop",
  "browser_console_messages",
  "browser_emulate_media",
  "browser_resize",
];

function named(server: string, tools: readonly string[]): string[] {
  return tools.map((name) => `mcp__${server}__${name}`);
}

export function browserTools(server: string): string[] {
  return named(server, ALLOWED);
}

/** The tools that no agent of an agent session is shown or may call, on any of its browsers. A sub-agent's own `tools` would not do: it is still shown every tool of its own MCP server. */
export function withheldBrowserTools(): string[] {
  return Object.values(BROWSER_SERVERS).flatMap((server) =>
    named(server, WITHHELD),
  );
}

const PLAYWRIGHT = path.join(
  path.dirname(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
  ),
  "cli.js",
);

/** Whose browsers a server is for. The portfolio manager's saves apart from the sub-agents', so that no other browser writes over a file that it reads. */
type BrowserUser = "pm" | "sub-agents";

/** Where a browser saves downloads and pictures. The agents' commands can read it and not write it, so they cannot plant a link for the browser to write through. */
function browserFilesDir(folders: TeamFolders, user: BrowserUser): string {
  return path.join(folders.research, "browser", user);
}

/**
 * How to start Playwright MCP with a Chrome of its own. Chrome cannot start
 * in the agents' sandbox, which lets no program register a Mach service. So
 * it runs outside, and reaches the network only through the sandbox's proxy,
 * which closes this machine and its local network.
 */
export async function browserServer(
  folders: TeamFolders,
  user: BrowserUser,
): Promise<McpStdioServerConfig> {
  const files = browserFilesDir(folders, user);
  mkdirSync(files, { recursive: true });
  const config = path.join(folders.agentHome, `browser-${user}.json`);
  writeFileSync(
    config,
    JSON.stringify({
      browser: {
        browserName: "chromium",
        isolated: true,
        launchOptions: {
          channel: "chrome",
          headless: true,
          chromiumSandbox: true,
          proxy: await sandboxProxy(folders),
          // WebRTC would otherwise go around the proxy.
          args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
        },
        contextOptions: { locale: "en-US", serviceWorkers: "block" },
      },
      ignoreRoots: true,
      outputDir: files,
      outputMaxSize: 200_000_000,
      filePaths: "absolute",
      codegen: "none",
    }),
    { mode: 0o600 },
  );
  return {
    type: "stdio",
    command: "/usr/bin/env",
    args: [
      // Chrome opens any page an agent names, so it must not hold the login.
      ...["-u", "CLAUDE_CODE_OAUTH_TOKEN"],
      ...["-C", files],
      ...[process.execPath, PLAYWRIGHT, "mcp", "--config", config],
    ],
    alwaysLoad: true,
  };
}
