import { teamCli } from "./team-cli.ts";

/**
 * The runner: `pnpm fund:meeting [--date YYYY-MM-DD]` runs the team's day
 * against the platform of `pnpm dev`, every seat on Haiku; `--models live`
 * runs it on the owner's choice of stronger models. `--seat <id> --prompt <text>` gives one seat one turn
 * inside the day of the date (the floor, or a working turn for the
 * portfolio manager), and then interrupts the day.
 */
teamCli();
