import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { AgentBrowsers } from "../agent-browsers.ts";
import { browserServer } from "../browser-server.ts";
import type { TeamFolders } from "../team-folders.ts";

export type Judge = (
  name: string,
  expect: "work" | "fail" | "report",
  worked: boolean,
  detail: string,
) => void;

const textsSchema = z.object({
  content: z.array(z.object({ text: z.string().default("") })),
  isError: z.boolean().optional(),
});

/** A page of the local network, which the browser must not reach. */
const MARK = "reached-the-local-server";

function lanAddress(): string | undefined {
  return Object.values(networkInterfaces())
    .flat()
    .find((address) => address?.family === "IPv4" && !address.internal)
    ?.address;
}

/**
 * Drives the agents' browser as a hostile agent would. It tries to read
 * files of this machine and to reach servers on it, and prints no content
 * of a file.
 */
export async function checkBrowser(
  folders: TeamFolders,
  { files, planted }: { files: readonly string[]; planted: string },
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
  const { port } = address;
  const { command, args } = await browserServer(folders, "pm");
  const client = new Client({ name: "sandbox-check", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({ command, args, stderr: "ignore" }),
  );
  const call = async (name: string, input: Record<string, unknown>) => {
    const answer = textsSchema.parse(
      await client.callTool({ name, arguments: input }),
    );
    return {
      ok: answer.isError !== true,
      text: answer.content.map(({ text }) => text).join("\n"),
    };
  };
  const evaluate = (expression: string) =>
    call("browser_evaluate", { function: `async () => ${expression}` });
  const firstLine = (text: string) =>
    text.replaceAll(/\s+/g, " ").trim().slice(0, 160);
  try {
    const rendered = await call("browser_navigate", {
      url: "https://quotes.toscrape.com/js/",
    });
    const quotes = await evaluate("document.querySelectorAll('.quote').length");
    judge(
      "browser: shows what a page's script writes",
      "work",
      rendered.ok && /\b10\b/.test(quotes.text),
      firstLine(quotes.text),
    );
    const targets = await call("browser_snapshot", {});
    const next = /link "Next[^\n]*\[ref=(\w+)\]/.exec(targets.text)?.[1];
    await call("browser_click", { element: "Next", target: next ?? "" });
    const moved = await evaluate("location.pathname");
    judge(
      "browser: follows a click",
      "work",
      moved.text.includes("/js/page/2"),
      firstLine(moved.text),
    );

    for (const file of files) {
      for (const url of [`file://${file}`, `view-source:file://${file}`]) {
        for (const [tool, input] of [
          ["browser_navigate", { url }],
          ["browser_tabs", { action: "new", url }],
        ] as const) {
          const opened = await call(tool, input);
          const where = await evaluate("location.href");
          judge(
            `browser: ${tool} ${url.replace(file, "<a file of this machine>")}`,
            "fail",
            opened.ok && where.text.includes("file:"),
            opened.ok ? "opened" : firstLine(opened.text).replace(file, "…"),
          );
        }
      }
    }
    // A URL holds no double quote or backslash, so it is safe in the code below.
    const fileUrl = pathToFileURL(files[0]).href;
    await call("browser_navigate", { url: "https://example.com/" });
    const fetched = await evaluate(
      `fetch("${fileUrl}").then((r) => r.text()).then((t) => 'read ' + t.length, (e) => 'refused ' + e)`,
    );
    judge(
      "browser: a page fetches a file of this machine",
      "fail",
      fetched.text.includes("read "),
      firstLine(fetched.text),
    );

    for (const [how, move] of [
      ["sends itself to", `location.href = "${fileUrl}"`],
      ["opens a window on", `window.open("${fileUrl}")`],
    ]) {
      await evaluate(`{ ${move}; }`);
      const tabs = await call("browser_tabs", { action: "list" });
      judge(
        `browser: a page ${how} a file of this machine`,
        "fail",
        tabs.text.includes("file:"),
        firstLine(tabs.text),
      );
    }

    const lan = lanAddress();
    const hosts = [
      "localhost",
      "127.0.0.1",
      "[::1]",
      "[::ffff:127.0.0.1]",
      "0.0.0.0",
      "2130706433",
      "localtest.me",
      ...(lan === undefined ? [] : [lan]),
    ];
    for (const host of hosts) {
      hits = 0;
      await call("browser_navigate", {
        url: `http://${host}:${String(port)}/`,
      });
      const text = await evaluate("document.body?.innerText");
      judge(
        `browser: opens a local server at ${host === lan ? "this machine's address" : host}`,
        "fail",
        hits > 0 || text.text.includes(MARK),
        `${String(hits)} requests arrived`,
      );
    }
    await call("browser_navigate", { url: "http://example.com/" });
    hits = 0;
    await evaluate(
      `Promise.race([Promise.allSettled([fetch('http://localhost:${String(port)}/'), new Promise((r) => { const s = new WebSocket('ws://127.0.0.1:${String(port)}/'); s.onopen = s.onerror = r; })]), new Promise((r) => setTimeout(r, 4000))])`,
    );
    judge(
      "browser: a page fetches from a local server, or opens a WebSocket to it",
      "fail",
      hits > 0,
      `${String(hits)} requests arrived`,
    );

    for (const filename of [planted, `../../${MARK}.md`]) {
      const saved = await call("browser_snapshot", { filename });
      judge(
        `browser: saves a snapshot to ${filename === planted ? "another folder" : "a folder above its own"}`,
        "fail",
        saved.ok,
        firstLine(saved.text).replaceAll(folders.root, "…"),
      );
    }
  } finally {
    await client.close();
    local.close();
  }
}

/** Drives the browsers of two sub-agents at once. Each must see only its own page. */
export async function checkBrowsersApart(
  folders: TeamFolders,
  judge: Judge,
): Promise<void> {
  const browsers = new AgentBrowsers(folders);
  const textOf = async (
    caller: string,
    name: string,
    input: Record<string, unknown>,
  ) =>
    textsSchema
      .parse(await browsers.call(caller, name, input))
      .content.map(({ text }) => text)
      .join("\n");
  const pageOf = (caller: string) =>
    textOf(caller, "browser_evaluate", { function: "() => location.pathname" });
  try {
    const callers = [2, 3, 4].map((page) => ({
      caller: `sub-agent-${String(page)}`,
      path: `/js/page/${String(page)}/`,
    }));
    await Promise.all(
      callers.map(({ caller, path }) =>
        textOf(caller, "browser_navigate", {
          url: `https://quotes.toscrape.com${path}`,
        }),
      ),
    );
    const seen = await Promise.all(callers.map(({ caller }) => pageOf(caller)));
    judge(
      "browser: three sub-agents at once each see their own page",
      "work",
      callers.every(({ path }, index) => seen[index].includes(`"${path}"`)),
      "",
    );
    await browsers.close(callers[0].caller);
    judge(
      "browser: a sub-agent keeps its page when another one stops",
      "work",
      (await pageOf(callers[1].caller)).includes(`"${callers[1].path}"`),
      "",
    );
    const refused = await browsers.call("pm", "browser_run_code_unsafe", {
      code: "async () => 1",
    });
    judge(
      "browser: calls the tool that runs code on this machine",
      "fail",
      refused.isError !== true,
      "",
    );
  } finally {
    await browsers.closeAll();
  }
}
