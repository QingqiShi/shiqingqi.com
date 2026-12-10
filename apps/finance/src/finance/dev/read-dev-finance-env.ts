import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { getLocalFinanceDefaults } from "./get-local-finance-defaults.ts";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");

type Env = Partial<Record<string, string>>;

/** The environment that `next dev` sees: the shell's variables, then the values in the env files. */
function readNextDevEnv(appDir = APP_DIR): Env {
  const shellEnv = { ...process.env };
  const { parsedEnv } = loadEnvConfig(
    appDir,
    true,
    { info: () => {}, error: console.error },
    true,
  );
  // loadEnvConfig writes into process.env, removes empty values, and marks
  // process.env as loaded. Restore the shell's environment, so that `next dev`
  // receives it and loads the env files itself.
  for (const name of Object.keys(process.env)) {
    if (!(name in shellEnv)) Reflect.deleteProperty(process.env, name);
  }
  Object.assign(process.env, shellEnv);
  return { ...parsedEnv, ...shellEnv };
}

/**
 * The Finance settings for `next dev` in apps/finance. `defaults` holds the
 * local settings that dev adds, or is null when the developer set
 * `FINANCE_DATABASE_URL`. An empty `databaseUrl` means Finance is off.
 */
export function readDevFinanceEnv(databasePort: number) {
  const env = readNextDevEnv();
  const defaults = getLocalFinanceDefaults(env, databasePort);
  const settings = { ...env, ...defaults };
  return {
    defaults,
    databaseUrl: settings.FINANCE_DATABASE_URL ?? "",
  };
}
