import { teamCli } from "./team-cli.ts";

/**
 * The runner: `pnpm fund:runner` runs one team session against the server
 * of `pnpm dev`, every agent on Haiku: it resumes the latest team session
 * when that did not end, else begins a new one, dated today in New York;
 * `--models live` runs it on the user's choice of stronger models.
 * `--agent <id> --prompt <text>` gives one agent one turn inside that team
 * session, and then interrupts it.
 */
teamCli();
