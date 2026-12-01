import { describe, expect, it } from "vitest";
import { modelPlan } from "./model-plans.ts";

describe("the model plan of a run", () => {
  it("is Haiku for every role with no effort unless the run asks for the live plan by name", () => {
    const development = modelPlan(undefined);
    expect(new Set(Object.values(development.models))).toEqual(
      new Set(["haiku"]),
    );
    expect(development.effort).toBeUndefined();
    expect(modelPlan("live")).toEqual({
      models: { pm: "fable", risk: "fable", analyst: "opus" },
      effort: "high",
    });
    expect(() => modelPlan("fable")).toThrow();
  });
});
