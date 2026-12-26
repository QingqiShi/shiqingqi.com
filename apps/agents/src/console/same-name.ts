import type { Label } from "@tuja/agent-harness/types";

/** A name that is the same in every language, such as the name of a tool. */
export function sameName(name: string): Label {
  return { en: name, zh: name };
}
