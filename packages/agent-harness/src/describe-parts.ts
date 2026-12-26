import { harnessKeys } from "./harness-keys.ts";
import type { HarnessSkill, HarnessTool, Label } from "./types.ts";

/** A tool whose description is in the app's code. */
function ownTool({
  name,
  description,
  input,
  fixed,
}: {
  name: string;
  description: string;
  input?: unknown;
  /** Why the user cannot edit the description. */
  fixed?: Label;
}): HarnessTool {
  return {
    name,
    description: {
      key: harnessKeys.toolDescription(name),
      text: description,
      ...(fixed && { fixed }),
    },
    enabledKey: harnessKeys.toolEnabled(name),
    input,
  };
}

/** A tool that comes from outside the app, which knows only `about` it. */
function givenTool(name: string, about: Label): HarnessTool {
  return {
    name,
    description: {
      key: harnessKeys.toolDescription(name),
      text: "",
      fixed: about,
    },
  };
}

function skill({
  name,
  description,
  text,
}: {
  name: string;
  description: string;
  text: string;
}): HarnessSkill {
  return {
    name,
    description: {
      key: harnessKeys.skillDescription(name),
      text: description,
    },
    body: { key: harnessKeys.skillBody(name), text },
    enabledKey: harnessKeys.skillEnabled(name),
  };
}

/** Builds the description of each kind of part. */
export const describeParts = { ownTool, givenTool, skill };
