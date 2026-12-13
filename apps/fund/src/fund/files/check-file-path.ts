import { ServerError } from "../server-error.ts";

export const MAX_PATH_LENGTH = 255;

/** The fund's investment thesis. It, `PLAYBOOK_PATH` and `RISK_POLICY_PATH` are the only fixed paths in the file store. */
export const THESIS_PATH = "thesis.md";
/** How the former team worked, as its portfolio manager wrote it. */
export const PLAYBOOK_PATH = "playbook.md";
/** The former risk officer's rules. */
export const RISK_POLICY_PATH = "risk-policy.md";
/** The files that the server keeps as records of the former team. No agent writes or deletes them. */
export const READ_ONLY_PATHS: readonly string[] = [
  PLAYBOOK_PATH,
  RISK_POLICY_PATH,
];

/** Each agent's own folder is `private/<agent id>/`. */
export const PRIVATE_FOLDER = "private";

/** The id of the agent whose own folder holds `path`, or undefined when `path` is outside every agent's own folder. */
export function privateOwner(path: string): string | undefined {
  const [top, owner] = path.split("/");
  return top === PRIVATE_FOLDER ? owner : undefined;
}

/**
 * Throws a `ServerError` unless `path` is relative and `/` separated, like
 * `research/AAPL.md`. A path has no leading `/`, no empty, `.` or `..` part,
 * and no backslash or control character.
 */
export function checkFilePath(path: string): string {
  const refuse = (why: string): never => {
    throw new ServerError(
      400,
      "invalid_path",
      `${JSON.stringify(path)} is not a valid file path: ${why} A path is relative and / separated, such as research/AAPL.md.`,
    );
  };
  if (path === "") refuse("it is empty.");
  if (path.length > MAX_PATH_LENGTH) {
    refuse(`it is longer than ${String(MAX_PATH_LENGTH)} characters.`);
  }
  if (path.startsWith("/")) refuse("it starts with /.");
  if (path.includes("\\")) refuse("it has a backslash.");
  const codes = Array.from({ length: path.length }, (_, i) =>
    path.charCodeAt(i),
  );
  if (codes.some((code) => code < 0x20 || code === 0x7f)) {
    refuse("it has a control character.");
  }
  for (const part of path.split("/")) {
    if (part === "") refuse("it has an empty part (// or a / at the end).");
    if (part === "." || part === "..") refuse(`it has a ${part} part.`);
    if (part.trim() !== part) {
      refuse("a part starts or ends with a space.");
    }
  }
  return path;
}
