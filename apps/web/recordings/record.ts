/**
 * Records each project of the home page's wheel in use, from its made-up local
 * data: `pnpm --filter web recordings [project…]`. It writes to
 * `public/recordings`. It uses the `pnpm dev` of an app that runs already, and
 * otherwise starts one. `--since <commit>` records only what the changes after
 * that commit reach. `--draft` records one version of each and not all four.
 */
import { execFile, execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { chromium, type Browser, type Cookie } from "@playwright/test";
import { z } from "zod";
import { Hand } from "./hand.ts";
import { PROJECT_RECORDINGS, type Locale } from "./projects.ts";

const run = promisify(execFile);
const OUT = path.resolve(import.meta.dirname, "../public/recordings");
const VIEWPORT = { width: 390, height: 520 };
const DENSITY = 2;
const FILTERS = `fps=30,scale=${String(VIEWPORT.width * DENSITY)}:${String(VIEWPORT.height * DENSITY)}:flags=lanczos,format=yuv420p`;
/** Apps that show nothing to a visitor who is not signed in. */
const SIGNED_IN = new Set(["finance", "agents", "fund", "buddy"]);

type Project = (typeof PROJECT_RECORDINGS)[number];
type SessionCookie = Pick<Cookie, "name" | "value">;

const PORT_SCRIPT = path.resolve(
  import.meta.dirname,
  "../../../scripts/get-worktree-port.mjs",
);

function originOf({ origin, portOffset = 0 }: Project) {
  if (origin) return origin;
  const port = execFileSync("node", [PORT_SCRIPT, String(portOffset)], {
    encoding: "utf8",
  });
  return `http://localhost:${port.trim()}`;
}

const isUp = (origin: string) =>
  fetch(origin, { signal: AbortSignal.timeout(60_000) }).then(
    ({ status }) => status < 500,
    () => false,
  );

/** Starts the app when it does not run yet. Returns what stops it again. */
async function serve(project: Project) {
  const origin = originOf(project);
  if (!project.app || (await isUp(origin))) return () => undefined;
  const server = spawn("pnpm", ["dev"], {
    cwd: path.resolve(import.meta.dirname, "../..", project.app),
    detached: true,
    stdio: "ignore",
  });
  const stop = () => {
    // The process group, because `pnpm dev` starts others.
    if (server.pid) process.kill(-server.pid, "SIGTERM");
  };
  const deadline = Date.now() + 180_000;
  while (!(await isUp(origin))) {
    if (Date.now() > deadline || server.exitCode !== null) {
      if (server.exitCode === null) stop();
      throw new Error(`${project.app} did not start.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return stop;
}

async function readSession(app: string): Promise<SessionCookie> {
  const { stdout } = await run("pnpm", ["--filter", app, `${app}:session`]);
  const match = /cookie-set (\S+) (\S+)/.exec(stdout);
  if (!match) throw new Error(`${app}:session printed no cookie.`);
  return { name: match[1], value: match[2] };
}

async function record(
  browser: Browser,
  project: Project,
  locale: Locale,
  theme: "light" | "dark",
  session?: SessionCookie,
) {
  const isTranslated = project.origin === undefined;
  const name = path.join(OUT, `${project.id}-${locale}-${theme}`);
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DENSITY,
    isMobile: true,
    hasTouch: true,
    colorScheme: theme,
    locale: locale === "zh" ? "zh-CN" : "en-GB",
    timezoneId: "Europe/London",
  });
  if (session) {
    await context.addCookies([
      { ...session, domain: "localhost", path: "/", httpOnly: true },
    ]);
  }
  const folder = await mkdtemp(path.join(tmpdir(), "recording-"));
  const page = await context.newPage();
  try {
    const hand = await Hand.on(page);
    const prefix = locale === "zh" && isTranslated ? "/zh" : "";
    await page.goto(`${originOf(project)}${prefix}${project.path}`, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await page
      .waitForLoadState("networkidle", { timeout: 20_000 })
      .catch(() => undefined);
    await page.waitForTimeout(2500);
    await project.prepare?.(hand, locale);

    const client = await context.newCDPSession(page);
    const frames: { file: string; at: number }[] = [];
    const writes: Promise<void>[] = [];
    client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      const file = path.join(folder, `${String(frames.length)}.jpg`);
      frames.push({ file, at: metadata.timestamp ?? Date.now() / 1000 });
      writes.push(writeFile(file, Buffer.from(data, "base64")));
      void client.send("Page.screencastFrameAck", { sessionId });
    });
    const started = Date.now() / 1000;
    await client.send("Page.startScreencast", {
      format: "jpeg",
      quality: 95,
      maxWidth: VIEWPORT.width * DENSITY,
      maxHeight: VIEWPORT.height * DENSITY,
    });
    await project.play(hand, locale);
    const ended = Date.now() / 1000;
    await client.send("Page.stopScreencast");
    await Promise.all(writes);
    await project.tidy?.(hand, locale);

    // The browser sends a picture only when the page changes, so each one
    // stays until the next.
    const shownAt = (time: number) =>
      time -
      hand.cuts.reduce(
        (sum, { from, to }) => sum + Math.max(0, Math.min(time, to) - from),
        0,
      );
    const list = frames.flatMap(({ file, at }, index) => {
      const from = shownAt(index === 0 ? started : at);
      const to = shownAt(
        index + 1 < frames.length ? frames[index + 1].at : ended,
      );
      return [
        `file '${file}'`,
        `duration ${Math.max(to - from, 0.001).toFixed(4)}`,
      ];
    });
    list.push(`file '${frames[frames.length - 1].file}'`);
    const listFile = path.join(folder, "frames.txt");
    await writeFile(listFile, list.join("\n"));
    const input = [
      "-y",
      "-v",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
    ];
    await run("ffmpeg", [
      ...input,
      "-vf",
      FILTERS,
      ...["-c:v", "libx264", "-preset", "slow", "-crf", "25"],
      ...["-movflags", "+faststart", "-an", `${name}.mp4`],
    ]);
    // The first picture of the video itself, so that nothing jumps when it plays.
    await run("ffmpeg", [
      ...["-y", "-v", "error", "-i", `${name}.mp4`],
      ...["-frames:v", "1", "-q:v", "3"],
      `${name}.jpg`,
    ]);
    console.log(
      `${path.basename(name)}: ${(shownAt(ended) - shownAt(started)).toFixed(1)} s, ${String(frames.length)} pictures`,
    );
  } catch (error) {
    await page
      .screenshot({ path: `${name}-failed.png`, timeout: 10_000 })
      .catch(() => undefined);
    throw error;
  } finally {
    await context.close();
    await rm(folder, { recursive: true, force: true });
  }
}

/** The projects that the changes after `commit` reach. */
function projectsSince(commit: string) {
  const cwd = path.resolve(import.meta.dirname, "../../..");
  const read = (command: string, args: string[]) =>
    execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      env: { ...process.env, TURBO_SCM_BASE: commit, TURBO_SCM_HEAD: "HEAD" },
    });
  const { packages } = z
    .object({
      packages: z.object({ items: z.array(z.object({ name: z.string() })) }),
    })
    .parse(
      JSON.parse(
        read("pnpm", ["exec", "turbo", "ls", "--affected", "--output=json"]),
      ),
    );
  const affected = new Set(packages.items.map(({ name }) => name));
  const files = read("git", ["diff", "--name-only", commit, "HEAD"]).split(
    "\n",
  );
  return PROJECT_RECORDINGS.filter(({ app, folder }) => {
    if (!app || !affected.has(app)) return false;
    // This app holds several projects, and most of its changes are not theirs.
    return (
      !folder ||
      files.some(
        (file) => file.startsWith("packages/") || file.includes(folder),
      )
    );
  });
}

async function main() {
  const { values, positionals: only } = parseArgs({
    allowPositionals: true,
    options: { draft: { type: "boolean" }, since: { type: "string" } },
  });
  const variants = values.draft
    ? ([["zh", "light"]] as const)
    : ([
        ["zh", "light"],
        ["zh", "dark"],
        ["en", "light"],
        ["en", "dark"],
      ] as const);
  await mkdir(OUT, { recursive: true });
  const projects = values.since
    ? projectsSince(values.since)
    : PROJECT_RECORDINGS.filter(
        ({ id }) => only.length === 0 || only.includes(id),
      );
  console.log(
    `To record: ${projects.map(({ id }) => id).join(", ") || "none"}`,
  );
  // Chrome draws without the graphics card of a virtual machine by default.
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=metal", "--ignore-gpu-blocklist"],
  });
  const failures: string[] = [];
  const fail = (name: string, error: unknown) => {
    failures.push(name);
    console.error(name, error);
  };
  try {
    for (const project of projects) {
      let stop: (() => void) | undefined;
      try {
        stop = await serve(project);
        const session =
          project.app && SIGNED_IN.has(project.app)
            ? await readSession(project.app)
            : undefined;
        if (project.app) {
          // A rehearsal, because `pnpm dev` compiles a page on its first visit.
          // On a slow machine that can take longer than the script waits.
          for (let attempt = 0; attempt < 3; attempt++) {
            const isDone = await record(
              browser,
              project,
              "zh",
              "light",
              session,
            ).then(
              () => true,
              () => false,
            );
            if (isDone) break;
          }
        }
        for (const [locale, theme] of variants) {
          // One at a time: two recordings at once take frames from each other.
          await record(browser, project, locale, theme, session).catch(
            (error: unknown) => {
              fail(`${project.id}-${locale}-${theme}`, error);
            },
          );
        }
      } catch (error) {
        fail(project.id, error);
      } finally {
        stop?.();
      }
    }
  } finally {
    await browser.close();
  }
  if (failures.length > 0)
    throw new Error(`Not recorded: ${failures.join(", ")}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
