import { describe, expect, it } from "vitest";
import { editedPreset, modelPreset } from "./model-presets.ts";

describe("the model preset of a runner process", () => {
  it("is Haiku for the portfolio manager and its sub-agents with no effort unless the runner process asks for the live preset by name", () => {
    const development = modelPreset(undefined);
    expect(new Set([development.pm, development.subagent])).toEqual(
      new Set(["haiku"]),
    );
    expect(development.effort).toBeUndefined();
    expect(modelPreset("live")).toEqual({
      pm: "fable",
      subagent: "opus",
      effort: "high",
      subagentEffort: "high",
    });
    expect(() => modelPreset("fable")).toThrow();
  });

  it("keeps development on Haiku whatever model the user chose", () => {
    const edits = { model: "fable", effort: "max" };
    expect(editedPreset(modelPreset("live"), edits).pm).toBe("fable");
    const development = modelPreset("development");
    expect(editedPreset(development, edits)).toEqual(development);
  });
});
