import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

export function findTranscript(
  home: string,
  sessionId: string,
): string | undefined {
  const projects = path.join(home, ".claude", "projects");
  if (!existsSync(projects)) return undefined;
  for (const project of readdirSync(projects)) {
    const file = path.join(projects, project, `${sessionId}.jsonl`);
    if (existsSync(file)) return file;
  }
  return undefined;
}

/**
 * How many tool answers the agent process did not give the model whole,
 * because they were too long, in the transcript it wrote for an agent session.
 * Undefined when the transcript is not there.
 */
export function readCutAnswers(
  home: string,
  sessionId: string,
): number | undefined {
  const file = findTranscript(home, sessionId);
  if (file === undefined) return undefined;
  const text = readFileSync(file, "utf8");
  return (
    count(text, "exceeds maximum allowed tokens") +
    count(text, "<persisted-output>")
  );
}
