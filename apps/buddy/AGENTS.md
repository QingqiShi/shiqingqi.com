# Buddy

Buddy (搭子) at buddy.qingqi.dev shows a person's Claude pet, 小苗 (Miao), live on a phone. Anyone can sign up. Each of a person's Macs signs its pet state and uploads it, and Redis keeps it. The page `/u/[publicId]` and `GET /api/v1/u/[publicId]` show the pet, and anyone can see them once the owner makes the page public. Postgres holds the accounts and their Macs, and a daily Vercel cron copies each Mac's days into it.

## Gotchas

- **The Mac app is not in this repository.** Released Mac apps keep sending and reading what they did before, so the server must keep accepting and answering it. The names from before the rename (such as `machines` for `macs`) still pass through `upgradeLegacyBody` (`src/server/upload/upgrade-legacy-body.ts`) and `withLegacyNames` (`src/server/with-legacy-names.ts`). Remove them together, and only once no Mac app sends or reads the old names and Redis holds no data stored under them.
- **Postgres is the truth, and Redis is a copy.** The upload and the reads that a Mac signs never read Postgres; the page and the care route read it only for a visitor with a session cookie. After each change to an account or a Mac in Postgres, write Redis through `make-mac-registry.ts`. The daily cron writes it all again, so a lost Redis heals within a day.
- **No Redis write depends on data that another writer wrote.** So there is no Lua script and no compare-and-set: a read merges. Keep it that way for a new key.
- **No answer reveals who exists.** A private page and its read API answer exactly as a public id that no account has: 404. A request that a Mac signs gets the same 401 for every auth failure, including a private or unknown public id. Sign-up and recovery answer the same for every address. The server makes each public id itself, so no one picks one and sign-up reveals none.
- **Take the user id from the session**, never from a request body.
- **Row-level security is on for every table.** A signed-in user's queries run in `asViewer`, as the role `buddy_app`, and the cron's in `asArchive`, as `buddy_archive`. Only sign-in, migrations and the dev tools run as the owner of the tables. `buddy_app` cannot read the email, so `accountEmail` reads it as the owner.
- **The upload schema stays strict.** It refuses any key that it does not name, so that a PR title or a repository name never reaches the store.
- **The archive is a cold copy.** Nothing reads `buddy_usage_days` or `buddy_usage_models` for the page, and the archive keeps a removed Mac's rows.
- **`src/pet/` imports nothing from the rest of the app.** `PublicPetState` in `src/pet/types.ts` is both the read API's JSON and the page's input.
- **Set `BUDDY_AUTH_SECRET` once per deployment.** A new value breaks every Mac key in Redis until the next cron run.
- **`BUDDY_DEMO_USER`** names the account whose pet the home page shows, and only while that account's page is public. Otherwise the home page shows the dev fixture's pet.

## Working locally

- **Ports:** the app is `node ../../scripts/get-worktree-port.mjs 400` (or `BUDDY_PORT`), its PGlite database `… 2633`.
- **`pnpm dev`** starts a PGlite database in `.buddy-db/`, unless `BUDDY_DATABASE_URL` is set, and seeds the public account `qingqi` with the Mac `dev-mac`. Delete `.buddy-db/` to start over.
- **Without Redis** (`KV_REST_API_URL` and `KV_REST_API_TOKEN`), each process keeps a store in memory, and the auth rate limits are off. `pnpm dev` seeds that store with two Macs' snapshots, so `/u/qingqi` shows an awake pet. The pet falls asleep 30 minutes later; run `pnpm --filter buddy buddy:dev-upload` to wake it.
- **The dev key in `dev/dev-account.ts` is public.** Only the local dev database holds it.
- **To sign in from a coding agent** such as Claude Code, run `pnpm --filter buddy buddy:session` while `pnpm dev` runs, and set the cookie it prints on `http://localhost`. It signs in as the oldest account; `-- --public-id <id>` picks another, such as one without a Mac.
- **A local sign-up** finds its code in `apps/buddy/.buddy-mail/`.
- **`store/buddy-kv.test.ts`** also runs against a real Upstash Redis when `BUDDY_TEST_REDIS_REST_URL` and `BUDDY_TEST_REDIS_REST_TOKEN` name one that it may write to.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
