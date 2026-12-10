# Paper Fund

Paper Fund (模拟基金) is a paper-trading fund that a team of AI agents runs for the user. The **server** (`src/fund`) is the Next app: pages, the book, prices, and the team's files and message logs. The **runner** (`src/team`) is the team: Claude Agent SDK agents on the user's Mac that reach the server only through `POST /api/runner/<tool>`. One start of the runner program is a runner process, and the work it does for a day is a team session. A merge to the default branch reaches the live team at its next scheduled start.

The team's own files (playbook, risk policy, minutes) live outside this repository and are the team's to change. Don't add a rule, limit or role to the agents' prompts, tools or server that the user did not ask for.

## Gotchas

- A runner process on the live model preset (`fund:runner --models live`) needs the user's word for that process. Installing the scheduled job (`fund:schedule install`) starts a live runner process every weekday, so it too needs the user's word. `fund:meeting` is the old name of `fund:runner`, which a scheduled job installed before the rename still calls.
- The repository is public: nothing of the user's fund goes in it, in code, tests, fixtures, commits or PR text. That covers the playbook, the deposit, scenario files and anything from the team folders.
- The program never writes words an agent did not write into the message log or the minutes.
- Only the user's routes write the book (`recordFill`, `recordDividend`, `recordSplit`, `recordSpinOff`), each after `lockBook`.
- Stored closes are prices as traded, not split-adjusted: read prices only through `getCloses`, `sourceBars`, `getDividends` and `getSplits`.
- The database's network transfer is capped (5 GB a month), so anything that polls reads only what changed. Transcripts and file contents are gzipped Vercel Blob objects, never text in Postgres. Production and preview share one Blob store: never write over a blob, and delete one only when no row in either database names it.
- A runner tool commits its claim, change and answer in one transaction: use only the `db` it is given, and fetch market data before it.
- Keep an agent's tool list the same in every turn; a change rewrites its whole context to the prompt cache.
- The host never opens a path in the team's `files/`, `private/` or a workspace itself, because an agent can plant a link there.
- The analysts are the PM's to hire and dismiss: no agent id, analyst count or sector list in code; the server knows only the roles `pm`, `risk` and `analyst`.
- Raise `MESSAGE_LOG_FILE_FORMAT` in `logs-folder.ts` when the session files in the team folder's `logs/` change, and `TRANSCRIPT_VERSION` in `transcript-entry.ts` when a transcript entry does. When the team folder's layout changes, move what an earlier runner wrote in `migrate-team-folder.ts`.
- Never animate inside an SVG in the room: Safari repaints the whole SVG every frame.

## Working locally

- Ports: the app is `node ../../scripts/get-worktree-port.mjs 500`, its PGlite database `… 2833`. `pnpm dev` keeps the database in `.fund-db/`: delete it to start over and after a migration is generated again. Delete `.fund-blobs/` only together with it.
- The local PGlite database is one session that every client shares: never `SET` a session parameter on it.
- Sign in as an agent with `pnpm --filter fund fund:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- `/Users/Shared/fund-team` is the real fund's team folder, used only with `--base-url` naming a deployed server; `/Users/Shared/fund-team-dev` is the local one.
- Scripted days and scenarios need `pnpm dev` on an empty `.fund-db/` and a fresh team folder (`FUND_TEAM_DIR`).
- `pnpm fund:transcripts backfill` runs against a local server only.
- After a bump of `@anthropic-ai/claude-agent-sdk`, make a single-agent runner process first (`fund:runner --agent <id> --prompt '<text>'`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
