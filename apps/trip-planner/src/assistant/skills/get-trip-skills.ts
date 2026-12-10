import { readFile } from "node:fs/promises";
import path from "node:path";
import "server-only";
import { describeError } from "#src/assistant/describe-error.ts";

const TRIP_SKILL_NAMES = [
  "reading-bookings",
  "planning-itinerary",
  "pre-departure-check",
  "self-drive-trip",
  "one-base-trip",
  "study-visit-trip",
] as const;

export interface TripSkill {
  name: string;
  /** When to use it. */
  description: string;
  text: string;
}

const SKILL_MD =
  /^---\nname: (?<name>.+)\ndescription: (?<description>.+)\n---\n+(?<text>[\s\S]+)$/;

async function readSkill(name: string): Promise<TripSkill> {
  // `outputFileTracingIncludes` in next.config.js puts these files in the deployed function.
  const file = path.join(
    process.cwd(),
    "src/assistant/skills",
    name,
    "SKILL.md",
  );
  const skill = SKILL_MD.exec(await readFile(file, "utf8"))?.groups;
  if (skill?.name !== name) {
    throw new Error(`${name}/SKILL.md does not declare that name.`);
  }
  return { name, description: skill.description, text: skill.text };
}

let skills: readonly TripSkill[] | null = null;

/**
 * The skill files that tell the assistant how to plan trips, always in the
 * same order, so that the prefix of the model request stays the same. When
 * the files cannot be read, this returns none: the assistant then works
 * without skills, and the error is logged.
 */
export async function getTripSkills(): Promise<readonly TripSkill[]> {
  try {
    skills ??= await Promise.all(TRIP_SKILL_NAMES.map(readSkill));
    return skills;
  } catch (error) {
    console.error("The trip skills could not be read:", describeError(error));
    return [];
  }
}
