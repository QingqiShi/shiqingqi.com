`shiqingqi.com` is a pnpm monorepo: `apps/web` ships qingqi.dev, `apps/finance` ships Finance at finance.qingqi.dev, `apps/buddy` ships Buddy (搭子), the user's live Claude pet, at buddy.qingqi.dev, `apps/trip-planner` is a private trip reader, `apps/fund` is Paper Fund (模拟基金), the user's paper-trading AI portfolio manager, and `packages/*` are the `@tuja/*` internals. The design system is `@tuja/ui` in `packages/ui`.

# Gotchas

- Tests are Vitest, one package at a time. While you work, run only the area you changed: `pnpm --filter finance exec vitest run src/finance/recurring-rules` (the pattern matches file paths). In `apps/web` and `apps/finance`, `pnpm --filter <app> test` first runs the `pretest` codegen, which takes up to 60 s each time: use it once in a fresh worktree, and again after you change translated text, the palette, or component props. `packages/ui`'s `pretest` regenerates the effect-layer WGSL from its TGSL shaders (4–7 s). Run a whole package only when the change reaches beyond one area; CI runs every suite anyway. A directory pattern is faster than `vitest --changed` or `vitest related`, which crawl the full module graph.
- In `apps/web` and `apps/finance`, only `*.test.tsx` and `*.dom.test.ts` files get jsdom; other `*.test.ts` files run in Node. If a `.test.ts` file fails with `document is not defined`, rename it to `.dom.test.ts`.
- `pnpm build` neither type-checks nor lints; `pnpm build:tsc` is the type check.
- `pnpm test:e2e` is Playwright. Locally it reuses a server already up on the worktree port; otherwise it starts the production build, and rebuilds only when a source other than e2e and test files changed since the last build. `pnpm test:e2e:serve` in `apps/web` or `apps/finance` keeps such a server up between runs; restart it after you change app code. Finance's specs are in `apps/finance/e2e`.
- Evals hit real LLM APIs. `pnpm eval <filter>` runs one file of `apps/web` (e.g. `pnpm eval tmdb-search`), and `pnpm --filter finance eval <filter>` one of Finance, `pnpm --filter trip-planner eval <filter>` one of Trip Planner; run a bare `pnpm eval` only when the full suite is needed. When `.env.local` lacks a key the eval needs, such as `TYPESAFE_API_KEY`, run it from the app as `vercel env run -e development -- pnpm eval <filter>`: that loads Vercel's development variables for that one run and writes no file.
- Run `pnpm dev` from the one app you work on (e.g. `apps/web`), never from the root, which starts every app. The port is per worktree — `node scripts/get-worktree-port.mjs` prints it; never assume 3000. Other devices reach it at this machine's IP or `<hostname>.local`; `scripts/get-local-dev-origins.mjs` allow-lists those hosts for Next.
- Finance runs locally under `pnpm dev` in `apps/finance`, at the root of its own port (`node scripts/get-worktree-port.mjs 200`): unless `FINANCE_DATABASE_URL` is set, it starts a per-worktree PGlite database (`apps/finance/.finance-db/`), seeds it once, and sets local Finance defaults.
- Trip Planner does the same under `pnpm dev` in `apps/trip-planner` (`node scripts/get-worktree-port.mjs 100`): unless `TRIPS_DATABASE_URL` is set, it starts a per-worktree PGlite database (`apps/trip-planner/.trips-db/`) with the made-up sample trip. A trip shows only to its members, and in that database each user who signs up becomes an owner of the sample trip. The real trips are only in the deployed database. Sign-in is at `/sign-in` and no page links to it yet; a local sign-up finds its code in `apps/trip-planner/.trips-mail/`.
- To sign in to Finance as an agent, run `pnpm --filter finance finance:session` while `pnpm dev` runs in `apps/finance`, and set the cookie it prints. Use `http://localhost`: on a LAN host the cookie must be Secure. Finance's Playwright e2e cannot reuse this dev server; stop it first, or use `pnpm test:e2e:serve`.
- The deployed Finance databases are the Neon project `finance` in the Vercel-managed org, not the personal one: branch `main` is production and branch `preview` is a daily copy of it. Neon `list_projects` without `org_id` searches only the personal org and returns nothing, so call `list_organizations` first.
- The licensed Haffer font files are not in git. `predev` and `prebuild` download them with `LICENSED_FONTS_READ_WRITE_TOKEN` from the env or the app's env files (a Vercel env var in `qingqi-dev` and `finance`); without it the apps use the fallback font.
- `.env*` files are denied to the Read tool. `turbo.json` lists most environment variable names under `globalPassThroughEnv`; confirm a name there or in source before you use it.
- Never mock `server-only`: Vitest aliases it to a stub.
- On a `pg` Pool, open a transaction with `runTransaction` from `@tuja/server-db`, not drizzle's `db.transaction`: drizzle keeps the connection when BEGIN fails, and a few such failures leave the pool empty. `runTransaction` also throws when the work catches a statement error and the database then answers COMMIT with ROLLBACK; to go on after such an error, run the statement in a savepoint (`tx.transaction`). `restricted/pool-transaction` in `eslint.config.mjs` flags `db.transaction` on a request path of every app except `apps/web`.
- A PR adds at most one migration to each app's database, because every migration stays in that app's history for good. When the schema changes again before the merge, delete the PR's migration (the SQL file, its snapshot and its journal entry) and generate it again, with the statements that you wrote into it by hand; do not add a second one. A preview build may have applied the first version to the preview database. Drizzle applies there every migration whose `when` is later than the newest applied one, so the new migration fails on what the first one made. Ask the user before you undo the first one there. A migration on the default branch is never edited or deleted, because production has run it.
- For a one-off look at a page (a screenshot, the DOM, layout, a short recording), use playwright-cli against the running dev server: `open --device` emulates a phone and `cookie-set` signs in to Finance. A throwaway Playwright script costs a write-and-debug loop, and a throwaway e2e spec also costs a production build.
- `experimental.staleTimes.dynamic` in `apps/finance` and `apps/assistant` keeps a page that the client fetched for 5 minutes, so that a switch back to a tab shows at once. Give a new app with tabs the same setting. When client code changes data shown on such a page, it must call `router.refresh()`, which clears all of them, or the old page comes back.
- Parallel sessions share this machine, so every build, suite, and server slows the others. Stop the servers and databases you start before you finish. When you wait on a background job, give the wait a time limit and check that the job still runs: a wait whose condition never comes true sits until the 10-minute Bash timeout.

# Tests

Agents write most tests here, and an agent's test tends to freeze a choice that no human reviewed, such as a pixel value, a copy string or a call order. Such a test then breaks on harmless refactors and blocks them.

A test earns its place when it fails because something that the user or anyone using the app would notice broke, and keeps passing through a refactor that a human would call harmless. In practice that means:

- pure logic with a spec you can state in one sentence: money, dates, parsers, rule matching;
- security and data integrity;
- a regression test for a bug that really happened;
- a contract with an external system;
- one Playwright happy path per user journey.

Copy, styling, tokens, sizes, timing, DOM structure, which helper a module calls, and a design choice you just made are not worth a test. Review approves a choice; a test only freezes it. Cover distinct branches with a few cases, not a table of near-duplicates. A change does not need a new test by default.

Tests run against real implementations. `vi.mock` is a last resort at the store boundary — see `apps/web/src/app/api/ai-chat/route.test.ts`.

# Before a task is done

- Run `pnpm verify` — it lints and formats the changed files, then type-checks. Add `pnpm build` when the change touches config or bundling.
- If you need to verify visually (e.g. with Playwright CLI) and the dev server or preview deployment is unreachable, stop and ask the user to help; do not fall back to reading the code instead.
