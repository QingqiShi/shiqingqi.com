import { describe, expect, it } from "vitest";
import { modelPreset } from "./model-presets.ts";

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
});
