import { OFF } from "@tuja/agent-harness/harness-keys";
import type { Label } from "@tuja/agent-harness/types";
import { modelName } from "./model-name.ts";
import { sameName } from "./same-name.ts";

/** The value of a switch that is on. */
export const ON = "on";

const EFFORTS: Partial<Record<string, Label>> = {
  low: { en: "Low", zh: "低" },
  medium: { en: "Medium", zh: "中" },
  high: { en: "High", zh: "高" },
  xhigh: { en: "Very high", zh: "很高" },
  max: { en: "Highest", zh: "最高" },
};

/** The words for the value of a setting, or null when the part is a text. */
export function settingLabel(key: string, value: string): Label | null {
  if (/(^|\/)model$/.test(key)) return sameName(modelName(value));
  if (/(^|\/)effort$/.test(key)) return EFFORTS[value] ?? sameName(value);
  if (key.endsWith("/enabled")) {
    return value === OFF ? { en: "Off", zh: "停用" } : { en: "On", zh: "启用" };
  }
  return null;
}
