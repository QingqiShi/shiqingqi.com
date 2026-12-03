import { readdir } from "node:fs/promises";
import { expect, it } from "vitest";
import { getTripSkills } from "./get-trip-skills.ts";

it("gives every skill in the directory", async () => {
  const entries = await readdir(import.meta.dirname, { withFileTypes: true });
  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const skills = await getTripSkills();

  expect(skills.map((skill) => skill.name).sort()).toEqual(directories.sort());
});
