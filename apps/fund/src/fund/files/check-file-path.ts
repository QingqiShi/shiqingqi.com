import { PlatformError } from "../platform-error.ts";

export const MAX_PATH_LENGTH = 255;

/** The fund's investment thesis. With `PLAYBOOK_PATH` and `RISK_POLICY_PATH`, the only fixed paths of the file store. */
export const THESIS_PATH = "thesis.md";
/** How the team works, which the portfolio manager decides. */
export const PLAYBOOK_PATH = "playbook.md";
export const RISK_POLICY_PATH = "risk-policy.md";

/** `private/<seat id>/…` holds the files of one seat's own folder. */
export const PRIVATE_FOLDER = "private";

/** The seat whose own folder holds `path`, or undefined for a file of the team's folder. */
export function privateOwner(path: string): string | undefined {
  const [top, owner] = path.split("/");
  return top === PRIVATE_FOLDER ? owner : undefined;
}

/**
 * Refuses a path that is not relative and `/` separated, such as
 * `research/AAPL.md`: no leading `/`, no empty, `.` or `..` part, no
 * backslash or control character.
 */
export function checkFilePath(path: string): string {
  const refuse = (why: string): never => {
    throw new PlatformError(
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
