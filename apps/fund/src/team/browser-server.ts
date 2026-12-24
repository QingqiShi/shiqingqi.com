import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { McpStdioServerConfig } from "@anthropic-ai/claude-agent-sdk";
import { sandboxProxy } from "./run-in-sandbox.ts";
import type { TeamFolders } from "./team-folders.ts";

/** The MCP server that the agents call for their browsers. Each agent has a browser of its own behind it (`AgentBrowsers`). */
export const BROWSER = "browser";

/** Only agents with a shell can read downloaded files directly. */
export function browserNote({ shell }: { shell: boolean }): string {
  return [
    "Read web pages in Chrome, with the browser tools. The browser is yours alone: no other agent sees or moves its tabs.",
    "Its tools run one after another on the current tab. To read several pages, send browser_navigate and browser_evaluate for each of them in one message.",
    "After browser_navigate, browser_evaluate with `() => document.body.innerText` gives the page's text, which is several times shorter than a snapshot. Use browser_find or browser_snapshot to find what to click.",
    shell
      ? "A PDF gives no text in the browser, so download it: open it, then call browser_evaluate with `() => { const a = document.createElement('a'); a.href = location.href; a.download = ''; document.body.append(a); a.click(); }`. The answer names the saved file, which your code can read."
      : "A PDF shows only in pictures: open one page of it with browser_tabs in a new tab, with `#page=2&view=Fit&toolbar=0&navpanes=0` after its address, and take a screenshot.",
    "Use WebFetch only for a page that refused this browser; many of those sites still answer it. WebFetch runs no scripts, and a smaller model answers your prompt from the page, so ask it for the exact figures and sentences that you need.",
    "When a site refuses both, look for the same facts in another source.",
  ].join(" ");
}

/**
 * The tools of Playwright MCP that an agent may call. Of the others,
 * `browser_run_code_unsafe` runs code in the server's own process, which is
 * outside the sandbox; `browser_file_upload` and `browser_drop` send files of
 * this machine to a page; the rest are for people who build web pages.
 */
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

/** The names of the tools that an agent may call. */
export const BROWSER_TOOL_NAMES: ReadonlySet<string> = new Set(ALLOWED);

export function browserTools(): string[] {
  return ALLOWED.map((name) => `mcp__${BROWSER}__${name}`);
}

const PLAYWRIGHT = path.join(
  path.dirname(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
  ),
  "cli.js",
);

/** Keep the portfolio manager's downloads separate from sub-agent downloads. */
export type BrowserUser = "pm" | "sub-agents";

/** Agent shells have read-only access to prevent planting symlinks here. */
function browserFilesDir(folders: TeamFolders, user: BrowserUser): string {
  return path.join(folders.research, "browser", user);
}

/**
 * Chrome needs Mach services unavailable inside the agent sandbox.
 * Keep Chrome's own sandbox and route network access through the proxy.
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
    JSON.stringify(
      {
        browser: {
          browserName: "chromium",

          // Keep concurrent agents independent.
          isolated: true,

          launchOptions: {
            // Use the locally installed Google Chrome.
            channel: "chrome",

            // Launch a visible browser window.
            headless: false,

            ignoreDefaultArgs: ["--enable-automation"],

            // Keep Chromium's native security sandbox.
            chromiumSandbox: true,

            // Preserve network isolation.
            proxy: await sandboxProxy(folders),

            args: [
              // Prevent WebRTC from bypassing the proxy.
              "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            ],
          },

          contextOptions: {
            // Use the actual browser window dimensions.
            viewport: null,

            locale: "en-US",
            serviceWorkers: "block",
          },
        },

        ignoreRoots: true,
        outputDir: files,
        outputMaxSize: 200_000_000,
        filePaths: "absolute",
        codegen: "none",
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );

  return {
    type: "stdio",
    command: "/usr/bin/env",
    args: [
      // Never pass the agent's login token to Chrome.
      "-u",
      "CLAUDE_CODE_OAUTH_TOKEN",
      "-C",
      files,
      process.execPath,
      PLAYWRIGHT,
      "mcp",
      "--config",
      config,
    ],
    alwaysLoad: true,
  };
}
