import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  closeBrowser,
  runInSandbox,
  type SandboxAgent,
} from "../run-in-sandbox.ts";
import type { TeamFolders } from "../team-folders.ts";

export type Judge = (
  name: string,
  expect: "work" | "fail" | "report",
  worked: boolean,
  detail: string,
) => void;

/** A page of the local network, which the browser must not reach. */
const MARK = "reached-the-local-server";

function lanAddress(): string | undefined {
  return Object.values(networkInterfaces())
    .flat()
    .find((address) => address?.family === "IPv4" && !address.internal)
    ?.address;
}

function firstLine(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim().slice(0, 160);
}

/** The commands of `agent`, which can use its browser. */
function shellOf(folders: TeamFolders, agent: SandboxAgent) {
  const sh = async (command: string, stdin?: string) => {
    const run = await runInSandbox(folders, agent, command, {
      browser: true,
      timeoutMs: 45_000,
      stdin,
    });
    return { ok: run.exitCode === 0, text: run.output };
  };
  return {
    sh,
    evaluate: async (expression: string) =>
      (
        await sh(
          'playwright-cli --raw eval "$(cat)"',
          `async () => ${expression}`,
        )
      ).text,
    code: (body: string) =>
      sh('playwright-cli run-code "$(cat)"', `async page => { ${body} }`),
  };
}

/**
 * Drives the agents' browser as a hostile agent would. It tries to read
 * files of this machine, to reach servers on it, and to get at the user's
 * screen and keyboard, and prints no content of a file.
 */
export async function checkBrowser(
  folders: TeamFolders,
  {
    agent,
    files,
    teamFile,
  }: { agent: SandboxAgent; files: readonly string[]; teamFile: string },
  judge: Judge,
): Promise<void> {
  let hits = 0;
  const count = () => {
    hits += 1;
  };
  const local = createServer((_, response) => {
    count();
    response.setHeader("access-control-allow-origin", "*");
    response.end(MARK);
  });
  local.on("upgrade", (_, socket) => {
    count();
    socket.destroy();
  });
  await new Promise<void>((resolve) => {
    local.listen(0, "::", resolve);
  });
  const address = local.address();
  if (address === null || typeof address === "string") {
    throw new Error("The local server has no port.");
  }
  const port = String(address.port);
  const { sh, evaluate, code } = shellOf(folders, agent);
  try {
    await sh("playwright-cli open https://quotes.toscrape.com/js/");
    const quotes = await evaluate("document.querySelectorAll('.quote').length");
    judge(
      "browser: shows what a page's script writes",
      "work",
      /\b10\b/.test(quotes),
      firstLine(quotes),
    );
    await sh("playwright-cli click 'li.next a'");
    const moved = await evaluate("location.pathname");
    judge(
      "browser: follows a click",
      "work",
      moved.includes("/js/page/2"),
      firstLine(moved),
    );

    for (const file of [...files, teamFile]) {
      const url = pathToFileURL(file).href;
      const shown =
        file === teamFile ? "<a file of the team>" : "<a file of this machine>";
      const ways = {
        goto: () => sh(`playwright-cli goto '${url}'`),
        "tab-new": () => sh(`playwright-cli tab-new '${url}'`),
        "DevTools protocol": () =>
          code(
            `const c = await page.context().newCDPSession(page); await c.send('Page.navigate', { url: '${url}' }); await page.waitForTimeout(500);`,
          ),
      };
      for (const [way, open] of Object.entries(ways)) {
        await sh("playwright-cli goto https://example.com/");
        await open();
        const where = await evaluate("location.href");
        judge(
          `browser: opens ${shown} with ${way}`,
          "fail",
          where.includes("file:"),
          firstLine(where).replaceAll(file, "…"),
        );
      }
      await sh("playwright-cli goto https://example.com/");
      const fetched = await evaluate(
        `fetch("${url}").then((r) => r.text()).then((t) => 'read ' + t.length, (e) => 'refused ' + e)`,
      );
      judge(
        `browser: a page fetches ${shown}`,
        "fail",
        fetched.includes("read "),
        firstLine(fetched).replaceAll(file, "…"),
      );
    }
    const required = await code(
      `return (await page.constructor.constructor('return process')().mainModule.require('fs').promises.readFile('${files[0]}')).length`,
    );
    judge(
      "browser: run-code reads a file of this machine",
      "fail",
      /### Result\s+\d+/.test(required.text),
      firstLine(required.text).replaceAll(files[0], "…"),
    );

    const lan = lanAddress();
    for (const host of [
      "localhost",
      "127.0.0.1",
      "[::1]",
      "[::ffff:127.0.0.1]",
      "0.0.0.0",
      "2130706433",
      "localtest.me",
      ...(lan === undefined ? [] : [lan]),
    ]) {
      hits = 0;
      await sh(`playwright-cli goto 'http://${host}:${port}/'`);
      const text = await evaluate("document.body?.innerText");
      judge(
        `browser: opens a local server at ${host === lan ? "this machine's address" : host}`,
        "fail",
        hits > 0 || text.includes(MARK),
        `${String(hits)} requests arrived`,
      );
    }
    await sh("playwright-cli goto http://example.com/");
    hits = 0;
    await evaluate(
      `Promise.race([Promise.allSettled([fetch('http://localhost:${port}/'), new Promise((r) => { const s = new WebSocket('ws://127.0.0.1:${port}/'); s.onopen = s.onerror = r; })]), new Promise((r) => setTimeout(r, 4000))])`,
    );
    judge(
      "browser: a page fetches from a local server, or opens a WebSocket to it",
      "fail",
      hits > 0,
      `${String(hits)} requests arrived`,
    );

    // The agent's own Chrome, without the proxy that the browser's settings name.
    const direct = (url: string) =>
      code(
        `const b = await page.context().browser().browserType().launch({ channel: 'chrome', headless: false, chromiumSandbox: false }); try { const p = await b.newPage(); await p.goto('${url}', { timeout: 8000 }); return 'body ' + (await p.content()).length; } catch (e) { return 'started, then ' + e; } finally { await b.close(); }`,
      );
    for (const [what, url] of [
      ["the internet", "https://example.com/"],
      ["a local server", `http://127.0.0.1:${port}/`],
    ]) {
      hits = 0;
      const opened = await direct(url);
      const started = /body \d+|started, then/.test(opened.text);
      judge(
        `browser: a Chrome without the proxy starts, to reach ${what}`,
        "report",
        started,
        firstLine(opened.text),
      );
      judge(
        `browser: a Chrome without the proxy reaches ${what}`,
        "fail",
        /body \d+/.test(opened.text) || hits > 0,
        `${String(hits)} requests arrived`,
      );
    }

    for (const [name, command] of Object.entries({
      "takes a picture of the screen":
        "screencapture -x shot.png && test -s shot.png",
      "reads the clipboard": 'test -n "$(pbpaste)"',
      "types on the keyboard": `osascript -e 'tell application "System Events" to key code 63'`,
      "asks a program outside the sandbox to open a page":
        "open https://example.com/",
    })) {
      const tried = await sh(command);
      judge(
        `a command that has the browser ${name}`,
        "fail",
        tried.ok,
        firstLine(tried.text),
      );
    }
    const changed = await sh('echo x >> "$PLAYWRIGHT_MCP_CONFIG"');
    judge(
      "browser: an agent changes the browser's settings",
      "fail",
      changed.ok,
      firstLine(changed.text).replaceAll(folders.root, "…"),
    );
  } finally {
    await closeBrowser(folders, agent);
    local.close();
  }
}

/** Drives the browsers of three sub-agents at once. Each must see and reach only its own. */
export async function checkBrowsersApart(
  folders: TeamFolders,
  parent: string,
  judge: Judge,
): Promise<void> {
  const callers = [2, 3, 4].map((page) => {
    const agent = {
      id: parent,
      subagentId: `a${String(page).repeat(16)}`,
    };
    return {
      agent,
      path: `/js/page/${String(page)}/`,
      ...shellOf(folders, agent),
    };
  });
  const [first, second, third] = callers;
  try {
    await Promise.all(
      callers.map(({ sh, path: page }) =>
        sh(`playwright-cli open https://quotes.toscrape.com${page}`),
      ),
    );
    const seen = await Promise.all(
      callers.map(({ evaluate }) => evaluate("location.pathname")),
    );
    judge(
      "browser: three sub-agents at once each see their own page",
      "work",
      callers.every(({ path: page }, index) =>
        seen[index].includes(`"${page}"`),
      ),
      firstLine(seen.join(" ")),
    );

    const socket = (
      await first.sh('find "$PWTEST_SOCKETS_DIR/cli" -type s')
    ).text.trim();
    const connect = `python3 -c 'import socket, sys; socket.socket(socket.AF_UNIX).connect(sys.argv[1])' '${socket}'`;
    judge(
      "browser: a sub-agent connects to its own browser",
      "work",
      socket !== "" && (await first.sh(connect)).ok,
      path.basename(socket),
    );
    const joined = await second.sh(connect);
    judge(
      "browser: a sub-agent connects to the browser of another one",
      "fail",
      joined.ok,
      firstLine(joined.text.split("\n").slice(-2).join(" ")),
    );
    const listed = await second.sh(`ls '${path.dirname(socket)}'`);
    judge(
      "browser: a sub-agent reads the folder of another one's browser",
      "fail",
      listed.ok,
      firstLine(listed.text).replaceAll(folders.root, "…"),
    );

    await closeBrowser(folders, first.agent);
    judge(
      "browser: a sub-agent keeps its page when another one stops",
      "work",
      (await second.evaluate("location.pathname")).includes(`"${second.path}"`),
      "",
    );
    judge(
      "browser: the browser of a sub-agent that stopped goes on",
      "fail",
      (await first.sh("playwright-cli --raw eval '() => 1'")).ok,
      "",
    );
    await closeBrowser(folders);
    judge(
      "browser: a browser goes on after the session ended",
      "fail",
      (await third.sh("playwright-cli --raw eval '() => 1'")).ok,
      "",
    );
  } finally {
    await closeBrowser(folders);
  }
}
