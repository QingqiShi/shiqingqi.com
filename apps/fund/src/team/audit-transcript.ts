import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import path from "node:path";
import { z } from "zod";
import { ownerAccountTraces } from "./seed-agent-config.ts";
import { REPO_DIR } from "./team-folders.ts";

const packageSchema = z.object({ name: z.string().min(1) });

export interface OwnerTraces {
  home: string;
  repo: string;
  userName: string;
  /** The account's email address and names, which a seat may see. */
  account: string[];
  /** The repository's and the site's names, in lower case. */
  names: string[];
  /** Values that stay in the host program: the runner secret and the identity for the SEC. */
  secrets: string[];
}

export interface TranscriptFindings {
  /** What the model saw that it must not see, by name only. */
  leaks: string[];
  /** How often the login name shows: the sandbox can show it, so it is reported, not stopped. */
  userName: number;
  /** Tool answers that the agent process did not give whole, because they were too long. */
  cutAnswers: number;
}

const SITE_DOMAIN = "qingqi.dev";
const ADDRESS = /[^\s<>()]+@[^\s<>()]+/;

function repositoryNames(): string[] {
  const { name } = packageSchema.parse(
    JSON.parse(readFileSync(path.join(REPO_DIR, "package.json"), "utf8")),
  );
  return [name, name.split(".")[0], path.basename(REPO_DIR), SITE_DOMAIN].map(
    (value) => value.toLowerCase(),
  );
}

/**
 * The traces of the owner and of the host program. `secrets` are the values
 * that no seat may get: the runner secret, and the identity the program
 * gives the SEC, whole and its address alone.
 */
export function ownerTraces(
  secrets: readonly string[],
  account: () => string[] = ownerAccountTraces,
): OwnerTraces {
  return {
    home: homedir(),
    repo: REPO_DIR,
    userName: userInfo().username,
    account: account(),
    names: repositoryNames(),
    secrets: secrets.flatMap((secret) => {
      const address = ADDRESS.exec(secret)?.[0];
      return address === undefined || address === secret
        ? [secret]
        : [secret, address];
    }),
  };
}

function count(text: string, part: string): number {
  return part === "" ? 0 : text.split(part).length - 1;
}

/** Finds in a session transcript the traces of the owner and of the host program that no seat may see. */
export function auditTranscript(
  text: string,
  owner: OwnerTraces,
): TranscriptFindings {
  const checks: [string, string][] = [
    ["the home folder's path", owner.home],
    ["the program's path", owner.repo],
  ];
  // The owner permits the account's email address and names in a seat's
  // context. They are removed before the search, because the address can
  // hold the site's domain.
  const lower = owner.account
    .reduce((rest, part) => rest.split(part).join(""), text)
    .toLowerCase();
  const leaks = [
    ...new Set([
      ...checks
        .filter(([, part]) => count(text, part) > 0)
        .map(([label]) => label),
      ...(owner.names.some((name) => count(lower, name) > 0)
        ? ["the repository's or the site's name"]
        : []),
      ...(owner.secrets.some((secret) => count(text, secret) > 0)
        ? ["a secret of the host program"]
        : []),
    ]),
  ];
  return {
    leaks,
    userName: count(text, owner.userName),
    cutAnswers:
      count(text, "exceeds maximum allowed tokens") +
      count(text, "<persisted-output>"),
  };
}

function withoutAnyCase(text: string, part: string): string {
  const lower = text.toLowerCase();
  let kept = "";
  let from = 0;
  for (
    let at = lower.indexOf(part);
    at !== -1;
    at = lower.indexOf(part, from)
  ) {
    kept += `${text.slice(from, at)}…`;
    from = at + part.length;
  }
  return kept + text.slice(from);
}

/**
 * A text for the site with every trace of the owner and of the host
 * program taken out: what the audit of a transcript looks for, and the
 * account's email address and names and the login name besides, which a
 * seat may see but the site must not show.
 */
export function withoutOwnerTraces(text: string, owner: OwnerTraces): string {
  const exact = [...owner.secrets, ...owner.account]
    .filter((part) => part !== "")
    .sort((a, b) => b.length - a.length);
  const paths = exact
    .reduce((rest, part) => rest.split(part).join("…"), text)
    .split(owner.repo)
    .join("…")
    .split(owner.home)
    .join("~");
  const named = owner.names.reduce(withoutAnyCase, paths);
  return owner.userName === "" ? named : named.split(owner.userName).join("…");
}

function findTranscript(home: string, sessionId: string): string | undefined {
  const projects = path.join(home, ".claude", "projects");
  if (!existsSync(projects)) return undefined;
  for (const project of readdirSync(projects)) {
    const file = path.join(projects, project, `${sessionId}.jsonl`);
    if (existsSync(file)) return file;
  }
  return undefined;
}

/**
 * Reads the transcript that the agent process wrote for a session, which
 * holds every text the model got, and counts in it the traces of the owner
 * for the usage report. Undefined when the transcript is not there.
 */
export function readTranscript(
  home: string,
  sessionId: string,
  owner: OwnerTraces,
): TranscriptFindings | undefined {
  const file = findTranscript(home, sessionId);
  return file === undefined
    ? undefined
    : auditTranscript(readFileSync(file, "utf8"), owner);
}
