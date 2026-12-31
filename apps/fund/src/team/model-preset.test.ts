import { defaultValues } from "@tuja/agent-harness/default-values";
import { describe, expect, it } from "vitest";
import { HARNESS_IDS } from "#src/fund/runner/harness-ids.ts";
import { modelPreset, presetName } from "./model-preset.ts";
import { subagents } from "./subagents.ts";

const CHOSEN = {
  ...defaultValues(HARNESS_IDS.portfolioManager),
  model: "fable",
  effort: "max",
  "subagent/researcher/model": "opus",
  "subagent/researcher/effort": "low",
};

const researcherOn = (preset: ReturnType<typeof modelPreset>) =>
  subagents(CHOSEN, preset, { browser: false }).researcher;

describe("the model preset of a runner process", () => {
  it("is the development one unless the runner process asks for the live one by name", () => {
    expect(presetName(undefined)).toBe("development");
    expect(presetName("live")).toBe("live");
    expect(() => presetName("fable")).toThrow();
  });

  it("takes the user's choices when it is live", () => {
    const live = modelPreset("live", CHOSEN);
    expect(live).toMatchObject({ pm: "fable", effort: "max" });
    expect(researcherOn(live)).toMatchObject({ model: "opus", effort: "low" });
  });

  it("keeps every agent on Haiku in development, whatever model the user chose", () => {
    const development = modelPreset("development", CHOSEN);
    expect(development).toEqual({
      pm: "haiku",
      subagent: "haiku",
      forceSubagent: true,
    });
    expect(researcherOn(development).model).toBe("haiku");
    expect(researcherOn(development).effort).toBeUndefined();
  });
});
