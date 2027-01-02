import { z } from "zod";
import { BROWSER_COMMAND } from "./install-browser.ts";

const bashSchema = z.object({ command: z.string() });

/** The name that the investor's page shows an agent's tool call by: a command that uses the browser shows as the browser. */
export function shownTool(name: string, input: unknown): string {
  return name === "bash" &&
    bashSchema.safeParse(input).data?.command.includes(BROWSER_COMMAND) === true
    ? "browser"
    : name;
}
