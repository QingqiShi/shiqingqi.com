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

/** An answer larger than this, in UTF-8 bytes of its JSON, is saved as a file. */
const MAX_INLINE_BYTES = 20_000;
const HEAD_CHARS = 1_500;
const ANSWERS_FOLDER = "answers";

/** The input of the tool: the dataset and every field of any dataset. */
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
  "Most results are cached for the day; pass refresh: true to fetch again.",
  "A large result is saved as a file in the research folder and the result gives its path; read it with bash.",
].join("\n");

function refuse(name: DataSetName, problem: string): ResearchError {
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

/**
 * Saves a large answer under `answers/` in the research folder, and gives
 * where it is with a short view of it in its place.
 */
async function saveAnswer(
  name: DataSetName,
  input: DataInput,
  answer: unknown,
  { dir, now }: DataContext,
) {
  const hash = createHash("sha256")
    .update(sortedJson(input))
    .digest("hex")
    .slice(0, 10);
  const file = researchFile([ANSWERS_FOLDER], `${name}-${hash}.json`);
  const body = JSON.stringify(answer, null, 2);
  await writeAtomically(absolutePath(dir, file), body, now);
  const keys =
    answer !== null && typeof answer === "object" && !Array.isArray(answer)
      ? Object.fromEntries(
          Object.entries(answer).map(([key, value]) => [
            key,
            Buffer.byteLength(
              JSON.stringify(value === undefined ? null : value),
            ),
          ]),
        )
      : {};
  return {
    file,
    bytes: Buffer.byteLength(body),
    keys,
    head: body.slice(0, HEAD_CHARS),
    note: "The answer is too large to show here, so it is saved as JSON in the research folder at file (relative to that folder). keys gives the size in bytes of each top-level part, and head is the first characters of the file. Read it with bash, for example with python3.",
  };
}

/**
 * Runs `get_data`: checks that the fields given are the dataset's, has the
 * dataset check them, and runs it. A `ResearchError` has a message that a
 * seat can act on; any other error is the program's own.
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
    throw refuse(
      name,
      `The ${name} dataset does not take ${foreign.join(", ")}.`,
    );
  }
  const typed = z.object(DATA_FIELDS).safeParse(given);
  if (!typed.success) {
    throw refuse(
      name,
      `The input is not valid: ${typed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}.`,
    );
  }
  const input: DataInput = typed.data;
  try {
    const answer = await dataset.run(input, context);
    const json = JSON.stringify(answer ?? null);
    if (Buffer.byteLength(json) <= MAX_INLINE_BYTES) return answer;
    return await saveAnswer(name, input, answer, context);
  } catch (error) {
    if (error instanceof DataInputError) {
      throw refuse(name, `The input is not valid: ${error.issues}.`);
    }
    throw error;
  }
}
