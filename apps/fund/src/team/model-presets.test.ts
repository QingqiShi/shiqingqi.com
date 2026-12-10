import { describe, expect, it } from "vitest";
import { modelPreset } from "./model-presets.ts";

describe("the model preset of a runner process", () => {
  it("is Haiku for every role with no effort unless the runner process asks for the live preset by name", () => {
    const development = modelPreset(undefined);
    expect(
      new Set([...Object.values(development.models), development.subagent]),
    ).toEqual(new Set(["haiku"]));
    expect(development.effort).toBeUndefined();
    expect(modelPreset("live")).toEqual({
      models: { pm: "fable", risk: "fable", analyst: "opus" },
      subagent: "sonnet",
      effort: "high",
    });
    expect(() => modelPreset("fable")).toThrow();
  });
});
