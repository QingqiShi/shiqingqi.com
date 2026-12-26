import { expect, it } from "vitest";
import {
  choiceOf,
  enabledSkills,
  enabledTools,
  fillIn,
  promptOf,
} from "./value-of.ts";

const SECTIONS = [{ key: "prompt/role" }, { key: "prompt/rules" }];

it("joins the sections of a prompt and leaves out an emptied one", () => {
  expect(
    promptOf(SECTIONS, { "prompt/role": "Role.", "prompt/rules": "Rules." }),
  ).toBe("Role.\n\nRules.");
  expect(
    promptOf(SECTIONS, { "prompt/role": "Role.", "prompt/rules": " " }),
  ).toBe("Role.");
});

it("refuses a prompt that lacks a section or has no words", () => {
  expect(() => promptOf(SECTIONS, { "prompt/role": "Role." })).toThrow(
    "prompt/rules",
  );
  expect(() =>
    promptOf(SECTIONS, { "prompt/role": "", "prompt/rules": "" }),
  ).toThrow("empty");
});

it("fills in the names that it knows and leaves the others", () => {
  expect(fillIn("At most {{max}} of {{other}}.", { max: 3 })).toBe(
    "At most 3 of {{other}}.",
  );
});

it("leaves out what the user turned off", () => {
  const values = {
    "tool/a/enabled": "off",
    "tool/b/enabled": "on",
    "skill/x/enabled": "off",
    "skill/y/description": "When.",
    "skill/y/body": "How.",
  };
  expect(
    enabledTools([{ name: "a" }, { name: "b" }, { name: "c" }], values),
  ).toEqual([{ name: "b" }, { name: "c" }]);
  expect(enabledSkills(["x", "y"], values)).toEqual([
    { name: "y", description: "When.", text: "How." },
  ]);
});

it("refuses a choice that the code does not offer", () => {
  expect(choiceOf({ model: "haiku" }, "model", ["haiku", "opus"])).toBe(
    "haiku",
  );
  expect(() => choiceOf({ model: "old" }, "model", ["haiku"])).toThrow("old");
});
