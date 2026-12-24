# Paper Fund

Paper Fund (模拟基金) is a paper-trading fund. An AI portfolio manager runs it for the user.

The server is the Next app in `src/fund`. It holds the pages, the book (the fund's ledger), the prices, and the team's files and message logs.

The runner is the team, in `src/team`. The portfolio manager is a Claude Agent SDK agent that runs on the user's Mac, with sub-agents for research and bear cases. It reaches the server only through `POST /api/runner/<tool>`.

One start of the runner program is a runner process. The work the runner does for one day is a team session. After a merge to the default branch, the live team picks up the change at its next scheduled start.

Each session the portfolio manager starts from the fund's goal and the scoreboard, checks that its views and the cases on the holdings and on the stocks on watch still hold today, reads the fund's screen and researches the stocks it chooses from it, compares each holding with the best candidates by their cases, and places or cancels orders where a judgement has changed or a gap is large enough. The fund runs the screen (`src/fund/screen`), and the portfolio manager owns its conditions and what counts as a sharp move. It writes them with `write_screen` as versions with a reason, and the investor reads every version. There is no default: until the portfolio manager sets conditions, the screen does not run, the first message says so, and the end-of-session check tells the portfolio manager once. The conditions filter only on market figures, never on cases or on what was read. At each session start the runner calls `get_screen` and saves both lists, the stocks that pass and the stocks that moved sharply, as a file in the research folder (`screen/<date-time>.json`). Each list holds up to 1,000 stocks and states how many passed. The file holds the market figures and the conditions that found them, but never the reason, the holdings or any case, because the sub-agents can read the research folder. The first message gives the conditions, how many stocks each list has, which of them the fund holds or has a case on, and the file's path; it names no other stock. The server stores nothing of the lists and never leaves a stock out because the team has a case on it. The server enforces the limits on each order. `docs/redesign-checks.md` describes this way of deciding, what it assumes, and what to check one day, two days, a week and a month after it shipped. When a check fails, trace it to its assumption and derive that part again; do not patch.

The team's own records are the views, the cases, the cash views, and the notes and scripts in the portfolio manager's private folder. They live outside this repository, and the portfolio manager changes them. A judgement is written in one of them only: a view says why businesses and industries change, and a case why the fund owns, watches or passed on one stock. Each of the three kinds of case has its own fields and its own tool, and every kind has a conclusion: one sentence that the investor reads first. A current case that was written before cases had one gets it when the portfolio manager adds it with `write_conclusion`. That tool writes no new version, because a new version would restart the price that the stock is tracked from. A case is a judgement, not a record that the portfolio manager read about a stock: nothing in the fund records which stocks it has read, and no code may treat a stock differently because it has a case, beyond what the case says. The notes hold facts, dates and tools; the prompt says that a note cannot set a rule for later sessions. A buy carries only how it is worked, because its reasons are its stock's case; a sell may add one sentence that no case holds, such as the stock it makes room for. The ideal portfolios and their differences are only on the pages of the sessions that wrote them, and `thesis.md`, which restated the views and the cases, is deleted. Everything the former team left is archived: every file version, session, reminder, order, trade log line, investor note and trading desk note that existed when the migration `0018_former_team_notes` ran carries `archived` (`0017_former_team_archive` did the same for all but the notes), and so does a later fill's trade log line that quotes an archived order. No runner tool gives an agent the archived files, sessions, reminders or notes, any note on an archived order, or the text of archived orders and trade log lines; the investor's pages show all of it. No agent sees the costs from before the fund's start, and an agent sees the costs of the agents that left the team since then only as one sum. The server names the latest such migration (`formerTeamCutover` in the answer to `open_team_session`), and at the runner's first start after each one, it moves the copies in the team folder, the metrics included, to `former-team/<cutover>/`, which no sandbox reads. The investor's page on the former risk policy reads only the archived versions of `risk-policy.md`, so a file that the portfolio manager writes at that path shows in the Files list like any other. Do not add a rule, limit or role to the agents' prompts, to their tools or to the server when the user did not ask for it.

## Gotchas

- A runner process on the live model preset (`fund:runner --models live`) must have the user's go-ahead for that process each time.
- `fund:schedule install` installs two launchd jobs that start live runner processes, so it also needs the user's go-ahead. The scheduled job starts one every weekday. The listener starts one only when the user asks for a start on the Manager page.
- `fund:meeting` is the old name of `fund:runner`. A scheduled job that was installed before the rename still calls it.
- The repository is public. Never put anything about the user's fund in it: not in code, tests, fixtures, commits or PR text. This covers the playbook, the deposit, the scenario files and anything from the team folders.
- The portfolio manager sees the site as the investor does. `look_at_page` photographs a page in the Mac's Chrome at a phone's size, in the language that the team writes in and never in translation, and a tool that saves a text for the investor answers with pictures of the pages that show it (`shown-on.ts`). There are no drafts: a text is saved first and looked at on its real page. A new page that shows the portfolio manager's texts opens through `openPage`, after a check that it shows nothing of the former team, and joins `site-page.ts` and `shown-on.ts`.
- The session that wrote a version can change its words until the New York day or the session ends (`canReword`). The version keeps its price at writing. A call that changes anything but the words writes a new version. After that no words change, because they are what the version is judged by.
- The browser that photographs a page runs outside the agents' sandbox and holds the runner secret, so it loads nothing but the server's own files and opens no path that an agent wrote: `sitePage` builds the path again. A failure of it must stay an answer to the agent: a throw in a tool ends the session.
- The agents read web pages in a browser first, and with WebFetch when a site refuses the browser: the user wants the browser to be the main way. The browser is Playwright MCP (`browser-server.ts`), and the runner starts one for the portfolio manager and one for each running sub-agent (`agent-browsers.ts`). Do not give it to a sub-agent definition as an MCP server: the Agent SDK starts that once for all sub-agents of a type, and they then move each other's tabs. Chrome cannot start in the sandbox, so it runs outside it. It reaches the network only through the sandbox's proxy, it opens no `file:` address, and the runner refuses `browser_run_code_unsafe`, because it runs code on the host. After a change to its settings or to Playwright's version, run `fund:sandbox-check`, which attacks it. Many sites refuse it.
- Code must never write words into the message log or the minutes that an agent did not write.
- Only the routes that the user operates write to the book: `recordFill`, `recordDividend`, `recordSplit` and `recordSpinOff`. Each of them calls `lockBook` first.
- The fund's record starts at the current team's first session: the date of the first team session that is not archived. The return, the S&P 500 comparison, the cost of cash, the value chart, the lots' costs, realised profit and the team's expenses all count from the close before that date, with what the book held then as the initial position (`fundRecord` in `fund-record.ts`). The book's rows stay as they are. Read the figures through `loadFundState`, `getBook` or `loadLiveValuation`, which apply the start, and not from a bare `derivePortfolio`.
- The runner books the team's expenses (the cost of the agents' model usage) into `team_expenses` with `record_expenses`. They are not in the book, because the book's cash mirrors the broker account and no one pays them from it. They lower only the fund's net value and its return, and only those dated on or after the fund's start.
- Stored closes are prices as traded. They are not adjusted for splits. Read prices only through `getCloses`, `sourceBars`, `getDividends` and `getSplits`.
- The database's network transfer is capped at 5 GB a month. Code that polls must read only what changed.
- The listener polls `POST /api/runner/start` every 30 seconds. While Redis holds no waiting start request, that route must not query the database, or the database never scales to zero.
- Transcripts and file contents are gzipped Vercel Blob objects. Never store them as text in Postgres.
- Production and preview share one Blob store. Never delete a blob. Write over one only with the same bytes (a file content's name is its hash), or as the writer of its segmented stream, with the etag it last got (`streams/segment-name.ts`). The one exception: a call may delete a blob that it wrote moments before and that nothing names.
- Transcripts and runner events are segmented streams of blobs: writing them writes no rows to the database.
- A runner tool stores its request-id claim, its change and its answer in one transaction. So the tool must use only the `db` it is given, and must fetch market data before the transaction starts.
- An agent's tool list must stay the same in every turn. A change misses the prompt cache, so the agent's whole context is written to the cache again.
- The runner program must never open a path in the team's `files/`, in `private/` or in an agent's workspace. An agent can plant a link there.
- `get_data` saves the data that an agent computes on as a file, and answers with the file's path and a summary, whatever the size and whoever calls. Never put that data in the answer: it fills the agent's context with numbers that a model cannot compute on reliably. So every agent that has `get_data` needs `bash`. A sub-agent's `bash` reads only the research folder (`agentFilesystem` in `run-in-sandbox.ts`).
- `get_cases` and `get_views` return either a list of all judgements (cases or views) or one judgement in full. The list leaves out what a judgement says, on purpose: when the list had the conclusions, the PM replaced cases that it had not read in full. Reading one at a time also keeps the text close, in the context, to the work on it. The number of judgements only grows, and a text that the PM reads long before it uses it may be compacted away by then.
- The user decided that the descriptions of the fund's agent tools say what a tool does and returns, and that neither they nor the agents' prompt teach how or when to use a tool. The `agent-instructions` skill says to put the use of a tool in its description; do not follow it there.
- Only the PM runs. Its sub-agents, `researcher` and `bear-case`, are in `src/team/subagents.ts`, and the runner refuses their calls of every tool of the fund except `get_data`, `bash` and a scenario's stand-ins for the web tools, so that they read none of the PM's records. The server still keeps the roles `risk` and `analyst`, because sessions of the former team must still read and replay.
- When the session files in the team folder's `logs/` change, raise `MESSAGE_LOG_FILE_FORMAT` in `logs-folder.ts`.
- When a transcript entry changes, raise `TRANSCRIPT_VERSION` in `transcript-entry.ts`.
- When the layout of the team folder changes, move what an earlier runner wrote, in `migrate-team-folder.ts`.
- On a Chinese page, the team's words show in Haiku's translation (`src/translation/`), for the investor only. Render agent-written text through `useTeamTexts`, `TeamText` or `TeamMarkdown`, and never the investor's or the server's words. A page that loads such text wraps its content in `TeamTextSeed` with `loadTeamTextSeed`, so that kept translations show from the first paint. No runner tool reads a translation. A long translation's blob is written with `create`, never over another.
- Never animate inside an SVG in the room (the page that draws the team as a scene). Safari repaints the whole SVG on every frame.

## Working locally

- Print the app's port with `node ../../scripts/get-worktree-port.mjs 500`, and the port of its PGlite database with `node ../../scripts/get-worktree-port.mjs 2833`.
- `pnpm dev` keeps the database in `.fund-db/`. Delete that folder to start over. Delete it also after you generate a migration again.
- Delete `.fund-blobs/` only together with `.fund-db/`.
- The local PGlite database is a single session that every client shares. Never `SET` a session parameter on it.
- To sign in from a coding agent such as Claude Code, run `pnpm --filter fund fund:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- `/Users/Shared/fund-team` is the real fund's team folder. Use it only with `--base-url` that names a deployed server.
- `/Users/Shared/fund-team-dev` is the local team folder.
- To run scripted days and scenarios, start `pnpm dev` on an empty `.fund-db/` and use a fresh team folder (set `FUND_TEAM_DIR`).
- `pnpm fund:transcripts backfill` runs only against a local server.
- After you bump `@anthropic-ai/claude-agent-sdk`, first make a runner process with a single agent: `fund:runner --agent <id> --prompt '<text>'`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
