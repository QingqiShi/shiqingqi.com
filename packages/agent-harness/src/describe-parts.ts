import { harnessKeys } from "./harness-keys.ts";
import type { HarnessSkill, HarnessTool, Label } from "./types.ts";

/** A tool that the app defines. */
function ownTool(name: string, input?: Record<string, unknown>): HarnessTool {
  return {
    name,
    description: { key: harnessKeys.toolDescription(name) },
    enabledKey: harnessKeys.toolEnabled(name),
    input,
  };
}

/** A tool that comes from outside the app, which knows only `about` it. */
function givenTool(name: string, about: Label): HarnessTool {
  return {
    name,
    description: { key: harnessKeys.toolDescription(name), fixed: about },
  };
}

function skill(name: string): HarnessSkill {
  return {
    name,
    description: { key: harnessKeys.skillDescription(name) },
    body: { key: harnessKeys.skillBody(name) },
    enabledKey: harnessKeys.skillEnabled(name),
  };
}

/** Builds each kind of part. */
export const describeParts = { ownTool, givenTool, skill };
