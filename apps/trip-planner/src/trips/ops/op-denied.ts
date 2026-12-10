/** Thrown when an op cannot apply. The message is the reason, which goes to the sender. */
export class OpDenied extends Error {}

/** The first issue of a failed parse, prefixed with its path. */
export function issueText(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): string {
  const [issue] = error.issues;
  const path = issue.path.map(String).join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}
