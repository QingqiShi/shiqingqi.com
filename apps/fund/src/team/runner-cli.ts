import { teamCli } from "./team-cli.ts";

/**
 * The runner. `pnpm fund:runner` runs one team session against the server
 * of `pnpm dev`, with every agent on Haiku. It resumes the latest team
 * session if that did not end, and otherwise begins a new one, dated today
 * in New York. `--models live` runs the stronger models that the user
 * chose. `--agent <id> --prompt <text>` gives one agent one turn in that
 * team session, then interrupts it. The Mac's listener adds `--on-request`
 * when it starts the runner for the user's request on the Manager page.
 */
teamCli();
