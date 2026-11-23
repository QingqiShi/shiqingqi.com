import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { liveSourceProvider } from "./live-source-provider.ts";
import { APP_DIR, researchDir } from "./research-dir.ts";
import { ResearchError } from "./research-error.ts";
import { RESEARCH_TOOLS, researchToolNamed } from "./research-tools.ts";

function readInput(text: string | undefined): unknown {
  if (text === undefined || text.trim() === "") return {};
  try {
    const input: unknown = JSON.parse(text);
    return input;
  } catch {
    throw new ResearchError(
      "invalid_json",
      'The input is not valid JSON. Give it as one JSON object in single quotes, such as \'{"symbols":["AAPL"]}\'.',
    );
  }
}

/**
 * Runs one research tool by hand and prints its JSON answer, or its error:
 * `pnpm fund:research <tool> '<json input>'`. It reads `FUND_TEAM_DIR`
 * and `FUND_SEC_USER_AGENT` from the shell and the app's env files.
 */
async function main() {
  const args = process.argv.slice(2);
  const name = args.at(0);
  if (name === undefined) {
    console.log("Usage: pnpm fund:research <tool> '<json input>'\n");
    for (const tool of RESEARCH_TOOLS) {
      console.log(`${tool.name}: ${tool.description}`);
    }
    return;
  }
  const tool = researchToolNamed(name);
  const input = readInput(args.at(1));
  const env = readNextDevEnv(APP_DIR);
  const answer = await tool.run(input, {
    dir: researchDir(env),
    provider: liveSourceProvider({
      secUserAgent: env.FUND_SEC_USER_AGENT || undefined,
    }),
    now: new Date(),
  });
  console.log(JSON.stringify(answer, null, 2));
}

main().catch((error: unknown) => {
  console.log(
    JSON.stringify(
      {
        error:
          error instanceof ResearchError
            ? { code: error.code, message: error.message, ...error.details }
            : {
                code: "internal",
                message: "The command failed for a reason it cannot report.",
              },
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
