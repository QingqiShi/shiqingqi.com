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

/** The transcripts of the subagents that an agent session started, next to its own. */
function subagentTranscripts(file: string): string[] {
  const dir = path.join(file.slice(0, -".jsonl".length), "subagents");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => path.join(dir, name));
}

/**
 * How many tool answers the agent process did not give the model whole,
 * because they were too long, in the transcripts it wrote for an agent
 * session and the subagents it started. Undefined when the agent session's
 * transcript is not there.
 */
export function readCutAnswers(
  home: string,
  sessionId: string,
): number | undefined {
  const file = findTranscript(home, sessionId);
  if (file === undefined) return undefined;
  return [file, ...subagentTranscripts(file)].reduce((total, each) => {
    const text = readFileSync(each, "utf8");
    return (
      total +
      count(text, "exceeds maximum allowed tokens") +
      count(text, "<persisted-output>")
    );
  }, 0);
}
