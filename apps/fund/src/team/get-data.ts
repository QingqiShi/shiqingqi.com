import { createHash } from "node:crypto";
import { z } from "zod";
import { ResearchError } from "#src/research/research-error.ts";
import {
  absolutePath,
  researchFile,
  writeAtomically,
} from "#src/research/research-file.ts";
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

/** An answer larger than this, in UTF-8 bytes of its JSON, is saved as a file. */
const MAX_INLINE_BYTES = 20_000;
const HEAD_CHARS = 1_500;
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
  "A dataset with a refresh parameter answers from stored data, most of it fetched once a day. Pass refresh: true to fetch the data again.",
  "In a result, now is the current time and fetchedAt is when that data was fetched, both in New York time.",
  "A large result is saved as a file in the research folder and the result gives its path; read it with bash.",
].join("\n");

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

const answerSchema = z.record(z.string(), z.unknown());

/**
 * Saves a large answer under `answers/` in the research folder. Returns the
 * file's path with a short view of the answer, to use in place of the answer.
 */
async function saveAnswer(
  name: DataSetName,
  input: DataInput,
  answer: Record<string, unknown>,
  { dir, now }: DataContext,
) {
  const hash = createHash("sha256")
    .update(sortedJson(input))
    .digest("hex")
    .slice(0, 10);
  const file = researchFile([ANSWERS_FOLDER], `${name}-${hash}.json`);
  const body = JSON.stringify(answer, null, 2);
  await writeAtomically(absolutePath(dir, file), body, now);
  const keys = Object.fromEntries(
    Object.entries(answer).map(([key, value]) => [
      key,
      Buffer.byteLength(JSON.stringify(value)),
    ]),
  );
  return {
    file,
    bytes: Buffer.byteLength(body),
    keys,
    head: body.slice(0, HEAD_CHARS),
    note: "The answer is too large to show here, so it is saved as JSON in the research folder at file (relative to that folder). keys gives the size in bytes of each top-level part, and head is the first characters of the file. Read it with bash, for example with python3.",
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
    (field) => field !== "dataset" && !takes.has(field),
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
  const input: DataInput = typed.data;
  try {
    const json = answerJson(await dataset.run(input, context));
    const answer = answerSchema.parse(JSON.parse(json));
    return {
      now: newYorkInstant(context.now),
      ...(Buffer.byteLength(json) <= MAX_INLINE_BYTES
        ? answer
        : await saveAnswer(name, input, answer, context)),
    };
  } catch (error) {
    if (error instanceof DataInputError) {
      throw deny(name, `The input is not valid: ${error.issues}.`);
    }
    throw error;
  }
}
