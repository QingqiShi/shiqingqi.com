import { teamCli } from "./team-cli.ts";

/**
 * The runner: `pnpm fund:meeting` runs one session of the team against the
 * platform of `pnpm dev`, every seat on Haiku: it carries on the latest
 * session when that did not end, else begins a new one, dated today in
 * New York; `--models live` runs it on the owner's
 * choice of stronger models. `--seat <id> --prompt <text>` gives one seat
 * one turn inside that session, and then interrupts it.
 */
teamCli();
