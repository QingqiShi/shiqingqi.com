import { z } from "zod";
import { asServerCall } from "#src/fund/runner/merged-tools.ts";
import { BROWSER_COMMAND } from "./install-browser.ts";

const bashSchema = z.object({ command: z.string() });

/** The name that the investor's page shows an agent's tool call by: a command that uses the browser shows as the browser, and a call of a merged tool as what it does. */
export function shownTool(name: string, input: unknown): string {
  return name === "bash" &&
    bashSchema.safeParse(input).data?.command.includes(BROWSER_COMMAND) === true
    ? "browser"
    : asServerCall(name, input).name;
}
