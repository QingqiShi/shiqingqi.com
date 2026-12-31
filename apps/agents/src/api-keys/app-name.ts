import { z } from "zod";

/** The app of the keys and agents from before keys had an app. All of them share it, so an old key still opens the agents that it registered. */
export const FIRST_APP = "My app";

/** The name of an app. The keys of a project with the same name open the same agents. */
export const appName = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]*$/u);
