import { describe, expect, it } from "vitest";
import {
  editedChoice,
  editedPrompt,
  editedSkills,
  editedTools,
  NO_EDITS,
} from "./edited-text.ts";
import { harnessKeys, OFF } from "./harness-keys.ts";

const sections = [
  { key: "prompt/role", text: "You are a cook." },
  { key: "prompt/rules", text: "Never burn the soup." },
];
const tools = [
  { name: "stir", description: "Stirs." },
  { name: "taste", description: "Tastes." },
];

describe("the user's edits of an agent", () => {
  it("replace a section, drop an emptied one, and skip a key that the code no longer has", () => {
    expect(editedPrompt(sections, NO_EDITS)).toBe(
      "You are a cook.\n\nNever burn the soup.",
    );
    expect(
      editedPrompt(sections, {
        "prompt/role": "You are a chef.",
        "prompt/rules": " ",
        "prompt/gone": "Old words.",
      }),
    ).toBe("You are a chef.");
  });

  it("change the description of a tool and take a tool away", () => {
    expect(
      editedTools(tools, {
        [harnessKeys.toolDescription("stir")]: "Stirs slowly.",
        [harnessKeys.toolEnabled("taste")]: OFF,
      }),
    ).toEqual([{ name: "stir", description: "Stirs slowly." }]);
  });

  it("change the words of a skill and take a skill away", () => {
    const skills = [
      { name: "soup", description: "How to cook soup.", text: "Boil." },
      { name: "bread", description: "How to bake bread.", text: "Bake." },
    ];
    expect(
      editedSkills(skills, {
        [harnessKeys.skillBody("soup")]: "Simmer.",
        [harnessKeys.skillEnabled("bread")]: OFF,
      }),
    ).toEqual([
      { name: "soup", description: "How to cook soup.", text: "Simmer." },
    ]);
  });

  it("choose only a value that the code offers", () => {
    const options = ["small", "large"] as const;
    expect(editedChoice({ model: "large" }, "model", "small", options)).toBe(
      "large",
    );
    expect(editedChoice({ model: "retired" }, "model", "small", options)).toBe(
      "small",
    );
  });
});
