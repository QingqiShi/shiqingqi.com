import { createHash } from "node:crypto";
import { z } from "zod";
import { ResearchError } from "#src/research/research-error.ts";
import {
  absolutePath,
  researchFile,
  writeAtomically,
} from "#src/research/research-file.ts";
import { MAX_ANSWER_BYTES } from "./answer.ts";
import {
  DATA_FIELDS,
  DATA_SETS,
  DataInputError,
  type DataContext,
  type DataInput,
  DATA_SET_NAMES,
  type DataSetName,
} from "./data-sets.ts";
import { newYorkInstant } from "./new-york-instant.ts";
import { plainText } from "./plain-text.ts";
import { textParts } from "./text-parts.ts";

const ANSWERS_FOLDER = "answers";

/** The input of the tool: the dataset name, and the fields of all datasets, of which each dataset takes some. */
export const GET_DATA_INPUT = z.strictObject({
  dataset: z.enum(DATA_SET_NAMES),
  ...DATA_FIELDS,
});

export const GET_DATA_DESCRIPTION = [
  "Fetches data. Name the dataset and give its parameters:",
  ...DATA_SET_NAMES.map((name) => {
    const { about, takes, source } = DATA_SETS[name];
    return `- ${name}: ${[about, takes, source].filter((part) => part !== undefined).join(" ")}`;
  }),
  "`prices` and `financial_facts` answer from stored data, most of it fetched once a day. `refresh: true` fetches it again, and no other dataset takes `refresh`.",
  "In an answer, `now` is the current time and `fetchedAt` is when that data was fetched, both in New York time.",
  "Some datasets save their data as a file in the research folder. The answer then gives the file's path and a summary, and the portfolio manager reads the file with its bash tool.",
  "With `part`, the answer holds the data itself and names no file.",
  "A long answer is divided into parts, and `part: 1` is the first.",
  "A sub-agent has no bash tool, so it always gets the data itself, starting from part 1 when it gives no `part`.",
].join("\n");

const ONLY_FILES =
  "The dataset `institutional_holdings` consists only of large files, and a sub-agent cannot open files. The portfolio manager can read them.";

function partLine(part: number, parts: number): string {
  const line = `This is part ${String(part)} of ${String(parts)}.`;
  return part === parts
    ? line
    : `${line} The same call with the next number in \`part\` gives the next part.`;
}

function deny(name: DataSetName, problem: string): ResearchError {
  const dataset = DATA_SETS[name];
  return new ResearchError(
    "invalid_input",
    `${problem} The ${name} dataset takes ${dataset.fields.join(", ")}: ${dataset.takes}`,
  );
}

function sortedJson(value: Record<string, unknown>): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}

/** The JSON of `answer` with each `fetchedAt` in New York time. */
function answerJson(answer: unknown): string {
  return JSON.stringify(answer ?? null, (key, value: unknown) =>
    key === "fetchedAt" && typeof value === "string"
      ? newYorkInstant(new Date(value))
      : value,
  );
}

/** The part of the answer that the caller asked for, as text, with a line that says which part it is when there are more. */
function partOf(answer: Record<string, unknown>, part: number): string {
  const parts = textParts(plainText(answer), MAX_ANSWER_BYTES - 500);
  const text = parts.at(part - 1);
  if (text === undefined) {
    throw new ResearchError(
      "no_such_part",
      `There is no part ${String(part)}. The number of parts in this answer is ${String(parts.length)}.`,
    );
  }
  return parts.length === 1
    ? text
    : `${partLine(part, parts.length)}\n\n${text}`;
}

const answerSchema = z.record(z.string(), z.unknown());

/**
 * Saves an answer whole under `answers/` in the research folder. Returns the
 * file's path with `summary`, to use in place of the answer.
 */
async function saveAnswer(
  name: DataSetName,
  input: DataInput,
  answer: Record<string, unknown>,
  summary: Record<string, unknown>,
  { dir, now }: DataContext,
) {
  const hash = createHash("sha256")
    .update(sortedJson(input))
    .digest("hex")
    .slice(0, 10);
  const file = researchFile([ANSWERS_FOLDER], `${name}-${hash}.json`);
  const body = JSON.stringify(answer, null, 2);
  await writeAtomically(absolutePath(dir, file), body, now);
  return {
    file,
    bytes: Buffer.byteLength(body),
    note: "The whole answer is saved as JSON in the research folder at file (relative to that folder), and summary outlines it. Read the file with bash, for example with python3.",
    summary,
  };
}

/**
 * Runs `get_data`. It checks that the given fields belong to the dataset,
 * has the dataset check them, and runs the dataset. The message of a
 * `ResearchError` is one that an agent can act on. Any other error comes
 * from the runner itself.
 */
export async function getData(
  raw: unknown,
  context: DataContext,
): Promise<unknown> {
  const given =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? Object.fromEntries(
          Object.entries(raw).filter(([, value]) => value !== undefined),
        )
      : {};
  const named = z.enum(DATA_SET_NAMES).safeParse(given.dataset);
  if (!named.success) {
    throw new ResearchError(
      "invalid_input",
      `Name the dataset: one of ${DATA_SET_NAMES.join(", ")}.`,
    );
  }
  const name = named.data;
  const dataset = DATA_SETS[name];
  const takes = new Set<string>(dataset.fields);
  const foreign = Object.keys(given).filter(
    (field) => field !== "dataset" && field !== "part" && !takes.has(field),
  );
  if (foreign.length > 0) {
    throw deny(
      name,
      `The ${name} dataset does not take ${foreign.join(", ")}.`,
    );
  }
  const typed = z.object(DATA_FIELDS).safeParse(given);
  if (!typed.success) {
    throw deny(
      name,
      `The input is not valid: ${typed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}.`,
    );
  }
  const { part, ...input } = typed.data;
  if (dataset.onlyFiles && !context.opensFiles) {
    throw new ResearchError("only_files", ONLY_FILES);
  }
  try {
    const json = answerJson(await dataset.run(input, context));
    const answer = answerSchema.parse(JSON.parse(json));
    const { saved, whole } = dataset;
    if (part !== undefined || !context.opensFiles) {
      const { files: _, ...data } = whole?.(answer, context) ?? answer;
      return partOf({ now: newYorkInstant(context.now), ...data }, part ?? 1);
    }
    return {
      now: newYorkInstant(context.now),
      ...(saved?.when(input)
        ? await saveAnswer(name, input, answer, saved.summary(answer), context)
        : answer),
    };
  } catch (error) {
    if (error instanceof DataInputError) {
      throw deny(name, `The input is not valid: ${error.issues}.`);
    }
    throw error;
  }
}
