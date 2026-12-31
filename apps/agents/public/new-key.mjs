// Asks Agents (https://agents.qingqi.dev) for an API key and saves the key
// without showing it, so that a coding agent can run this. The key does
// nothing until a person approves it on the page that this script links to.
//
//   node new-key.mjs --app "My shop" --save-to .env.local
//   node new-key.mjs --app "My shop" -- vercel env add AGENTS_API_KEY --environment production --sensitive --yes
//
// `--save-to` adds a line with AGENTS_API_KEY to the file. The command after
// `--` gets the key on its standard input. You can use both at once.
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const NAME = "AGENTS_API_KEY";
const site = process.env.AGENTS_APP_URL || "https://agents.qingqi.dev";

function stop(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  try {
    const { values, positionals } = parseArgs({
      options: { app: { type: "string" }, "save-to": { type: "string" } },
      allowPositionals: true,
    });
    return { app: values.app, file: values["save-to"], command: positionals };
  } catch (error) {
    return stop(error.message);
  }
}

const { app, file, command } = readOptions();
if (!app || (!file && command.length === 0)) {
  stop(
    'Say which app the key is for and where to save it: --app "My shop", with --save-to <file>, or with -- <command that reads the key>.',
  );
}

const text = file && existsSync(file) ? readFileSync(file, "utf8") : "";
if (file) {
  if (new RegExp(`^\\s*(export\\s+)?${NAME}\\s*=\\s*\\S`, "m").test(text)) {
    stop(`${file} has ${NAME} already. Remove that line to get a new key.`);
  }
  const { status } = spawnSync(
    "git",
    ["check-ignore", "-q", "--", path.basename(file)],
    { cwd: path.dirname(path.resolve(file)) },
  );
  if (status !== 0) {
    stop(
      `Git does not say that it ignores ${file}, so the key could be committed. Add the file to the .gitignore of a Git repository first, or give the key to a command after --.`,
    );
  }
}

const response = await fetch(new URL("/api/v1/keys", site), {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ app }),
  signal: AbortSignal.timeout(20_000),
}).catch((error) => stop(`Agents did not answer: ${error.message}`));
const answer = await response.json().catch(() => ({}));
if (!response.ok) {
  stop(`Agents gave no key: ${response.status} ${answer.error ?? ""}`);
}
const { key, ending, approveUrl } = answer;

if (command.length > 0) {
  const [program, ...args] = command;
  const run = spawnSync(program, args, { input: key, encoding: "utf8" });
  if (run.error || run.status !== 0) {
    const output = `${run.error?.message ?? ""}\n${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    console.error(output.replaceAll(key, "<the key>").trim());
    stop(
      "The command failed, so the key was not saved. Nobody can use it. Run this script again.",
    );
  }
}
if (file) {
  if (existsSync(file)) chmodSync(file, 0o600);
  const start = text === "" || text.endsWith("\n") ? "" : "\n";
  appendFileSync(file, `${start}${NAME}=${key}\n`, { mode: 0o600 });
}

console.log(`Saved a new key that ends in ${ending}.
It does nothing yet. Ask the person whose account it is for to open this link within 7 days, check that the page shows the same ending, and approve it:
${approveUrl}`);
