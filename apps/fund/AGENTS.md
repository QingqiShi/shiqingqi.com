# Paper Fund

Paper Fund (模拟基金) is a paper-trading fund that an AI team runs for one owner. There is no per-user data: every signed-in user sees the same fund.

It has two programs. The **platform** (`src/fund`, a Next app) shows the pages, takes the owner's fills, and keeps the book, the prices that the book and the pages read, the team's files, and the record and the seats' transcripts of each session. It enforces the hard rules, never calls a model and keeps no research data of its own; the transcripts hold excerpts of what the seats read.

The **runner** (`src/team`) is the team: Claude Agent SDK seats on the owner's Mac and subscription, which reach the platform only through `POST /api/runner/<tool>`. The research tools (`src/research`) fetch the S&P 500 list and SEC filings into a folder of raw files on the owner's Mac; the runner calls them in-process behind the seats' one data tool, `get_data`.

The seats get Yahoo Finance's and economic data with their own code, through skills.

Do not add a limit, a role or a rule that the owner did not ask for. Many choices below are the owner's; keep them unless the owner changes them.

## Standing rules

- A run on the live model plan (`fund:meeting --models live`) happens only at the owner's word, for that run. Installing the daily job (`fund:schedule install`) is the owner's yes to a live run on every weekday, so it too is only on the owner's word.
- No text a seat reads names anyone outside the team: not the owner, a repository, a site, or a trader. Whoever places orders and records fills is "the trading desk". This covers prompts, tool descriptions, the program's messages, the platform's answers and refusals, and the trade-log lines, in both languages. Texts only the site shows the owner are not covered.
- `seat-surface.test.ts` checks this for the prompts, tool descriptions and messages; the rest is on whoever writes it.
- An error or refusal is read by a model: it says what was wrong and what to do.
- `FUND_RUNNER_SECRET`, `FUND_SEC_USER_AGENT` and `FUND_REPORT_LANGUAGE` stay in the program: never printed, and no prompt, tool answer, sandbox, error, log or research file gets them. A seat's `bash` command text is never logged.
- No research answer or error holds an absolute path. The timeline holds no text, and the operations log in `records/` holds numbers and names only.
- The owner's data is never in the repository: not the playbook, not the starting deposit, not a scenario file. No command puts a playbook or a deposit into a deployed fund; the owner puts both in by hand before the first session.
- Never put a seat id, a number of analysts or a sector list in code. The platform gives meaning only to the roles `pm`, `risk` and `analyst`.
- No check of a session stops a run, and nothing caps turns, exchanges or usage (the owner's decision).
- The program never puts words where a seat did not put them: not in the record, not in the minutes.
- `pnpm fund:transcripts backfill` runs only against a local server unless the owner says otherwise.

## Working locally

- Ports: the app is `node ../../scripts/get-worktree-port.mjs 500`, its PGlite database `… 2833`.
- `pnpm dev` starts a per-worktree PGlite database in `.fund-db/` unless `FUND_DATABASE_URL` is set. Delete `.fund-db/` to start over, and after a migration is generated again.
- The local file versions name blobs in `.fund-blobs/`. Delete it only with `.fund-db/`: a write of content that a version already names puts no new blob.
- The local database is one PGlite session that every client shares, so a `SET` from one client changes all of them. A query script's `SET default_transaction_read_only = on` once made every write of the app fail. Never set a session parameter on it.
- Sign in as an agent with `pnpm --filter fund fund:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- Under `next dev` with no Resend key, email goes to `apps/fund/.fund-outbox/`.
- A local fund has no cash and no playbook until a dev tool puts made-up ones in, and only on the local database (`openLocalDb` refuses when `FUND_DATABASE_URL` is set). The canned days put both, `fund:scenario build` takes `--playbook <file>`, and `fund:rehearsal` puts only the deposit.
- `pnpm fund:rehearsal` plays a session with canned text through the real route, with no model.
- `FUND_AUTH_SECRET` on a deployment is set once.
- The research tools run on the owner's Mac, not on a deployment. `pnpm fund:research <tool> '<json>'` runs one by hand.

## The platform

### Storage

- The owner's rule (2026-12-05): the database stores only what the site needs and what cannot be fetched again on a new machine.
- Its network transfer is limited (5 GB a month on the free plan), so whatever polls or syncs reads only what changed: the live page's poll is one query while nothing changed, and the runner reads a session's record in full once a run, then only the entries after the last one it read.
- The seats' transcripts and the content of the team's files are gzipped blobs in Vercel Blob, never text in Postgres (the owner's decisions, 2026-12-04 and 2026-12-05: file contents were the fastest-growing part of the database).
- Production and preview share the one Blob store, so a blob that one database names can be named by the other. A blob is never written over with other bytes, and a file's content is never deleted.
- A blob is deleted only once no row names it. Two transcript reads at the same time could lose a whole transcript, when both joined the same parts into one pathname and the later one wrote over the joined blob (found in review).
- A write puts its blob first, outside any transaction. A blob that no row names, left by a refused or rolled-back write, is harmless.

### Money and the book

- All money is USD. The starting cash is one `cash_entries` deposit that the owner enters once. No code books it or holds its amount: a fund with no deposit has USD 0 and refuses every buy.
- The benchmark is the S&P 500 as a shadow account (the owner's model, 2026-12-05): each deposit buys the index with the same money at that moment's price. Its shares are stored with the deposit, because that price is the one market value that cannot be fetched again.
- A deposit without benchmark shares leaves nothing to compare: the pages say the S&P 500 cannot be compared and draw no line, rather than make up a base.
- The fund keeps no list of stocks it may buy: a buy needs only a price of its symbol.
- Only the owner's entries make the book: fills, dividends, confirmed splits and recorded spin-offs. No seat writes the book. These and their edits are the owner's routes, never in the runner interface, and `recordFill`, `recordDividend`, `recordSplit` and `recordSpinOff` are the only writers of their records.
- Two devices can record the same part fill at once, and the book would count both. So the fill form sends the fills it showed (`seen`), and a fill recorded since is changed, not added.
- The broker shows a commission in fractions of a cent; a fill keeps it to the cent.
- Dividends are recorded net of the 15% US withholding tax.
- Splits and spin-offs enter as the broker shows them. The data's spin-off ratio is the change in price, not the shares given, and the source also records a spin-off as a split with an unusual ratio. So the owner can answer "no split", and records a spin-off's shares and cash by hand.
- The owner can record a dividend or split that the data does not show, or shows differently. The only rule is that the fund held the stock at the open of that date; the entry is recorded as entered.
- The orders follow the broker. Nothing records that an order did not fill. A fill can come late, and a cancelled order takes fills up to its cancel date, because it can still have worked at the broker that day.
- An order's first day can be a day with no session, because an order placed while the market is closed waits at the broker for the next open.
- A confirmed split adjusts an open order as a broker does, so an order's shares can hold a fraction. The shares still open are always the whole number `open` of the order units, never its shares less those filled.
- The owner edits an entry in place; the journal keeps no old version and marks nothing as edited.
- Each owner entry and edit takes `lockBook` first, because each checks the book before it writes.
- Every refusal of an owner's route is a `DeskError` with its sentence in each language of the site.

### Hard rules and the risk gate

- The platform's hard rules are only: whole shares, limit orders, long only, no leverage, 30 days for each lot, and the commission counted in the cash a buy needs. A breach rejects the order; the platform never changes an order.
- Position and sector limits are not platform rules: they belong to the risk officer's policy file.
- Every order needs the risk officer's sign-off, the only gate after the hard rules. No code checks the case against a buy. An order is fixed once proposed.
- An unsigned order waits, across sessions, until it is signed, withdrawn, or past its last day (the owner's decision). An approval on a later date moves the order's first day, because only then does it reach the broker. No fill is ever recorded on an order the risk officer did not approve.

### Market data

- `yahoo-finance2`, for prices only.
- Daily closes are a cache for computing the NAV fast, nothing more. Only a session's close is stored, and only of the stocks the fund holds or held (from the first fill), a spin-off's new company, and the benchmark (from the first deposit). Nothing deletes stored prices when a symbol leaves the book.
- A seat's `get_bars` asks the source on every call and stores nothing. Any other read of a symbol or date the book does not need fetches it for that read alone.
- The cron runs at 02:00 UTC Tuesday to Saturday so the source has the day's final close. Its close of today replaces today's when the two differ, because the official close can replace the last trade in the minutes after the close. A final close of an earlier day, a dividend and a split are written once and never changed.
- `market_coverage` decides whether to fetch, never the age of the last bar.
- Every fetch runs up to now: Yahoo restates every earlier price after a split, but gives only the splits inside the range asked for. A close is turned back to the price as traded before it is stored; dividends and splits stay in the share units of their fetch. So read prices only through `getCloses`, `sourceBars`, `getDividends` and `getSplits`. The book never reads the raw splits.
- A failed fetch never gives an empty answer: a read names the symbols it got nothing of, and refuses only when it has nothing to give.
- The platform computes no ratio, screen or risk number: that is the team's work.
- Only the owner corrects data, and only a stored close (the owner's decision, 2026-12-05); the team has no tool for it. A correction is the owner's judgment, which no fetch gives again, so it is kept apart from the cache and read in place of the close. It never changes cash or share counts: a correction of `^GSPC` moves the benchmark's value, not a deposit's shares.

### Research

- The research folder is only a cache of raw source bodies: on a new computer every file is fetched again. It holds no `.env`, secret, header or source code.
- Yahoo Finance's quotes, statements, earnings and news and the economic series reach the seats as skills (`src/team/skills/`), not as `get_data` datasets (the owner's choice, 2026-12-04): an analyst's screen is code it keeps and reruns, and a script cannot call `get_data`.
- The news is Yahoo's news pages read with `WebFetch`, the owner's choice over a dataset of keyword searches.
- Requests other than the SEC's send a generic `User-Agent`. Without `FUND_SEC_USER_AGENT` the SEC is never called.

### Sessions

- The code and tables call a session a meeting (`meetings`, `meetingId`); the seats' texts call it a session, and a meeting is only speech within it.
- One session runs at a time. A session stored as `open` with no live run is a cut-off session.
- A start does nothing beyond opening (the owner's decision): it books no cash, fetches no prices, writes no expiry and delivers no reminder. Expiry is derived on read; nothing is written.
- Now is the real time. Only a development server takes another now, from `x-fund-clock`, which the dev tools use to play past dates.
- A start failure is reported to the Desk, and a seat's transcript is sent to the platform, with every trace of the owner taken out (`withoutOwnerTraces`).

### Seats and files

- The fixed seats are the PM and the risk officer. The analysts are the PM's to hire and dismiss. At most 6 at a time (`MAX_ANALYSTS`) is the owner's limit; there is no other check. Nothing of a dismissed analyst is deleted.
- The files are the team's memory, every version kept. The playbook is the owner's text; no code writes one.
- A team file is text: a file with a NUL character, as a binary file has, stays in the folder, unversioned.
- After the first playbook, the owner's only write to the team's files is setting one back to an earlier version on the Files page. That version stays the newest until the team has taken it.
- The record of a session is append-only.

### Runner interface

- A tool's input and description are in `runner-tool-inputs.ts`, which imports only zod, so the runner gives the seats the same inputs the route checks.
- The seat and the session come in headers, never in the body.
- A resent call has its effect once: the claim, the change and the answer commit in one transaction. So a tool's change uses only the `db` it is given, because another connection would wait on that transaction's locks; and a tool that fetches market data fetches before it, because a fetch from Yahoo must not hold a transaction open.
- Postgres refuses a NUL character in text and jsonb, so an input string with one is refused (`not_text`) before the tool runs, never a 500. Only `report_transcript` takes one, because its entries go only to Blob.

### Pages

- The Desk's fund line against the S&P 500 (`FundHero`) is the owner's most important part: on top at every width. The Desk has no long text; the free-form minutes open in a sheet.
- The Desk's to-do rows say without a tap what must not be missed: do not place, cancel at the broker, an order with no fill recorded has not filled, a split that is likely a spin-off.
- The Desk and the Portfolio show the cache first, then the latest prices (the owner's design, 2026-12-05): they render at the closes and switch their figures in place to the latest quotes. The history line stays on the closes, and a failed read keeps the closes.
- A post-market price is never written as a close: it would value the fund over the close of its date.
- The S&P 500 does not trade outside the regular session, so then the benchmark stays at its last close, and the page says so.
- A live read stands only for the book it was made for. After the owner saves a change, the page shows the closes and reads again at once, never the live figures of the book before.
- A session is known by when it began (New York date and time).
- The live session page was the owner's request. A replay is the live view plus a player; nothing else differs.
- A tap on a member in the room opens its own transcript: the owner asked to see each agent's work, not only what the agents said to each other.
- The room copies Buddy's pixel art and sprite technique; it does not import `apps/buddy`.
- Never animate inside an SVG in the room. Safari repaints the whole SVG every frame for a moving part inside it, which made the owner's phone hot. Moving things, and the buttons over the members, are their own elements over still SVGs.
- The chat's avatars stand still, because a record has hundreds of them.
- An analyst's look comes from its place among all analysts ever hired, so a dismissal changes no one else; never from its sector.
- When the page does not know who is at work, every member looks at work, so that no one looks idle.

## The runner

The runner imports no database or Next code, and the platform never imports it (`restricted/fund-team`, `restricted/fund-platform`). `src/research` imports no platform code (`restricted/fund-research`).

### Running it

- Canned days (`src/team/dev/canned-meeting.ts`) need `pnpm dev` on an empty `.fund-db/` and a fresh team folder (`FUND_TEAM_DIR` set to a new folder under `/Users/Shared`). A minutes file in `files/minutes/` left by an earlier database ends that session with it, and a `private/analyst-*` folder left behind is taken by a hire with the same id.
- The seats work at the same time, so a check on a run looks at what overlaps and what caused what, never at one order of the whole day.
- Scenarios build on an empty `.fund-db/` only, because bars are stored as the first fetch gives them. The scenario's team folder must be another root than the real one. Delete `.fund-db/` to drop a scenario.
- A scenario has no skills, so its seats have only the prices and the stand-in web tools of a made-up past.
- `/Users/Shared/fund-team` is the real fund's team folder, used only when `--base-url` names a deployed platform; `/Users/Shared/fund-team-dev` is for a local one. A team folder belongs to one platform, because the runner saves what it holds to that platform.
- `agent-home/` is read-only between runs: `chmod -R u+w` it before you delete it.
- After a bump of `@anthropic-ai/claude-agent-sdk`, make a single-seat run first (`fund:meeting --seat <id> --prompt '<text>'`): the agents' home and the transcript count rely on how the pinned Claude Code works.

### The daily start

- The launchd job runs Monday to Friday at the Mac time given with `--at` at install, 11:30 when it is not given; `~/Library/LaunchAgents/paper-fund.daily-start.plist` holds the time of the installed job. launchd starts a job the Mac slept through once on wake, at any hour, with no setting for it. So a scheduled run works only within two hours after its time on a weekday, and otherwise exits 0 with one log line.
- It starts at most one session a day and never carries one on (the owner's decision). A run by hand carries on a cut-off session.
- The job runs from its own clone (`~/.local/share/paper-fund/runner`), never from a checkout someone works in. Before each start it moves to the default branch and installs, so the runner matches the deployed platform and a merge reaches the team on the next start.
- The start script and its arguments are written into the job at install, so changing them needs the install again.
- The runner secret comes from a file so that it is in no process environment. The install copies only the SEC identity into the clone's env file.
- The Mac must be on with the owner logged in and the lid open: the subscription login is in the login keychain.
- `run.lock` asks `ps` for a process's start time in the C locale and UTC, because the daily job and a shell have different ones.

### Agent processes

- The development plan (Haiku for every seat) is the default, and a scenario always runs on it. Only the `--models live` flag chooses the live plan; no variable or setting does. The live plan (PM and risk officer on Fable, analysts on Opus, effort high) is the owner's choice of models.
- Each agent process gets a stripped environment with no API key or `CLAUDE_*`/`ANTHROPIC_*` variable, because an API key would outrank the subscription.
- No secret may be in the environment of any process on the owner's Mac while the team works, an agent process's included. A seat's sandbox can read the environment that any process of the owner's user started with (the `KERN_PROCARGS2` sysctl), and no sandbox rule denies it (checked 2026-12-07). This is why the runner secret comes from a file.
- Claude desktop starts each of its Claude Code sessions with `CLAUDE_CODE_OAUTH_TOKEN` in the environment, so a seat can read those tokens while such a session is open (found 2026-12-07). Nothing in this repository can change that.
- The agent processes sign in with the subscription token in `~/.config/paper-fund/claude-oauth-token` when that file exists (`claude setup-token`, valid one year). Each process gets it on a pipe at file descriptor 3 (`CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR`), never in its environment. Without the file they use the login in the login keychain. That login reaches a time limit that only `claude auth login` in a browser renews, and a daily start failed on it (2026-12-07).
- A start by hand runs under `env -i` with only `PATH` and `LANG`, as the daily job does, so that the runner process carries no variable of the shell it was started from.
- `HOME` is `agent-home/`, not the owner's home, because Claude Code gives the model the account's email address from its home folder and writes long tool answers under it. The account settings there are written without personal fields and made read-only.
- The address still reached a resumed session twice, cause unknown. The owner decided it needs no guard. After each attempt the program counts traces of the owner in the transcript for the usage report, with the account's address and names taken out first; nothing it finds stops a run.
- The only skills are the team's own. Before each run the program writes them as a plugin into `agent-home/`, because the agent process gives the model a skill's folder, which must not be in the repository.
- Thinking is `display: "summarized"`, so that the transcript holds a summary of the model's thinking for the site.
- The context window compacts at 400,000 tokens and the prompt cache lives 5 minutes (the owner's choice). In one 88-minute session about half the cost was 1-hour cache writes, mostly Opus seats rewriting whole histories of up to 870,000 tokens at the start of a turn.
- A seat has the same tools in every turn, and what a tool may do depends on state by refusal. A tool list that changes between turns rewrites the whole context to the prompt cache (found in a real run).
- A tool answer is plain text, not JSON (the owner's decision, 2026-12-05): it costs fewer tokens, and the owner reads it in the transcript sheet.
- A list of records is a table only when each row fits in 80 characters, so that it reads on a phone. The orders of a sign-off are in a fenced block, because the sheet shows the program's lines as Markdown, which would join them. The files the seats parse with code stay JSON.
- A tool answer over 40,000 bytes is cut, because Claude Code gives a seat no answer over about 25,000 tokens.
- The platform client waits for the platform for as long as it takes (the owner's decision); the seat is not told.

### Folders and the sandbox

- The team root is outside the home folder and the repository. Each seat's sandbox reads neither, nor the machine's temporary folders, nor the other seats' folders and workspaces, `seats/` or `agent-home/`. It cannot reach this machine or the local network, where the platform and its database listen.
- A seat's commands start in its workspace (`workspace/<seat>/`), for what can be made again: environments, packages, caches, downloads. The platform keeps nothing of it. Its memory goes in `private/<seat>/`, the one folder of its own that the platform keeps.
- The workspace is the owner's decision (2026-12-05), after a seat built a virtual environment in its own folder and the sync sent its 3,581 files, about 20 MB a session, to the platform.
- The host never opens a path in `files/`, `private/` or a workspace itself, because a seat can plant a link there. It reads and writes `files/` and `private/` only through Python run in a seat's sandbox.
- In `files/`, the program fixes only `thesis.md`, `playbook.md`, `risk-policy.md` and `minutes/<session>.md`, and creates no subfolder. The rest is the team's to organise (the owner's decision).
- A synced file change gets a seat as author only when that seat alone can have made it; otherwise it is stored with no author. A seat's unsynced work is never overwritten.
- `bash` sets `PIP_USE_DEPRECATED=legacy-certs`: pip's default certificate check asks the system's trust service, which the sandbox closes as a way out for data, and every install failed with `OSStatus -26276`.
- `pnpm fund:sandbox-check` runs a hostile script against the sandbox. `whoami` and a listing of `/Users` still show the user's name.

### Prompts

The owner asked for the seats to play the people of a real fund. A system prompt says who the seat is and to do the job as an experienced person does, then holds only what is particular to this fund: how it runs, the mandate, and what the owner asked of the role. It lists no generic duties and no meeting procedure.

- How the team works is in `playbook.md`, which the PM keeps. Every seat's first message of a run tells it to read it first.
- A standing rule lives in the description of the tool it governs, never in a message. Messages hold only what a person would say then.
- The PM writes the thesis from its own view of the market, and runs meetings as the playbook says. The risk policy is the risk officer's file. A session with no order or no meeting is valid.
- The mandate's objective is extraordinarily high long-term compound returns from exceptional businesses bought at fair prices, and it tells the seats that they are a team of self-organizing AI agents that keeps strict risk management and evolves its methodology; its holding period is years, with 30 days the least, and it sets no turnover; the PM keeps the fund's investment principles in writing.
- The seats are told no benchmark, though the site compares with the S&P 500.
- The team works in English unless `FUND_REPORT_LANGUAGE` is `zh` (the owner's choice). A fixed seat's `name` in `roster.json` is what seats see; its Chinese `displayName` is what the site shows.
- `MEETING_RULES` is the owner's text, word for word.

### How the seats work together

The owner's picture is how people work at a fund. Earlier designs were dropped for it (see "Dropped designs"); do not bring them back.

- The seats work at the same time, and nothing interrupts a turn. A tool returns at once and never carries what a colleague said or did; that reaches a seat at the start of its next turn.
- A message or report reaches only its addressees, and speech everyone, on every route: the turn's message, the record file and the tools. No tool returns the whole record. The record file's headings count only its own entries, so they do not show how many it leaves out.
- A change to what the record file holds or how it is written must raise `RECORD_FILE_FORMAT` in `records.ts`, or the closed sessions' files keep the old form.
- Only the PM starts a session. Every other seat starts when something arrives for it. A proposal of an earlier session brings the risk officer nothing at a start; the PM's index counts it.
- An analyst's or the risk officer's closing text after a turn of work goes to the PM alone, as its report. Before this, analysts repeated their long messages as their closing text and the PM could not tell who had finished. A blank closing still reports, so the PM always learns that a colleague finished.
- Nothing in the program stops a loop of acknowledgements between PM and analyst. The PM's prompt says a report that asks nothing needs no answer; that is the guard, by the owner's decision.
- During a meeting no seat can send a private message (the owner: "开会期间禁止私聊"); a refused message is neither recorded nor held. No closing text is sent to anyone during a meeting either.
- A meeting exists so that a decision rests on what everyone heard and could challenge. One real meeting produced 38 private reports against 6 times an analyst or the risk officer spoke.
- The PM can begin a meeting only when no colleague is at work and every report has reached it (the owner's rule).
- The PM's `At work:` line includes colleagues who just sent a message, because analysts send progress and keep working. A line that left them out told the PM that no analyst was at work while one was.
- Every seat is told to stop when it waits on a colleague. A PM that was not told waited in `sleep` calls of up to 290 s and read its messages late.
- A seat that has not been shown the floor cannot speak: one that spoke early was then shown the call and spoke again.
- A PM turn that starts while a colleague holds the floor is told so. Told only of a hand, a PM gave the floor away seconds after giving it.
- When a meeting goes quiet the PM is woken whether or not hands are up, because a hand it was told of and did not call on would otherwise leave no one to wake it. If that turn neither speaks nor ends the meeting, the program ends it, so a meeting always ends.
- A failed model turn is retried inside `AgentSessions`, below `Team`, so the floor and the marks of what was shown never see a failure a retry solved. Nothing counts as shown until the turn's session starts.
- When the PM is down for good, the run interrupts the session so that a start by hand can carry it on.
- A session carried on runs the seats in new agent sessions. Each gets what it knew before the cut, because no file it can read holds its messages.
- A session never runs as a copy. An acting copy of the PM once wrote the thesis and proposed orders that the PM's own session never learned of.
- The platform refuses a second sign-off, but accepts a second proposal of the same order or a second hire of the same name. That is why the program marks what each seat was shown and never shows it again as new.
- The minutes are only what the PM wrote in `files/minutes/<session>.md`. If it writes none after one reminder, the session ends with no minutes.
- The timeline and transcript reporters never block or fail a run, and their timers are unref'd so they never keep the process and its `run.lock` alive.

## Dropped designs

Each was built or proposed and then dropped; do not bring it back.

- A long-lived subscription token passed to the agent processes as `CLAUDE_CODE_OAUTH_TOKEN`: a seat could read it from the agent process's start environment.
- How the seats work together: seats speaking to each other with nested exchanges, a chair whose call ran a colleague's turn, a work stage and a meeting stage, one fixed meeting a day, rounds of one seat at a time, colleagues' actions attached to tool answers, a `speak` that waited for the room, and a meeting that ended with the PM's turn unless a hand held it on.
- A dataset of keyword news searches (`market_news`): the news is Yahoo's news pages through a skill.
- Yahoo's and the economic data as `get_data` datasets: a seat's script could not call them.
- The team correcting data (`correct_data`): only the owner corrects, and only a close.
- The platform storing every price that something asked for: it stores only what the book and the pages read.
- Transcripts and file contents as text in Postgres: they are blobs.
- A seat's commands starting in its own kept folder: its installs were synced to the platform.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
