<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Assistant

Assistant, at assistant.qingqi.dev, looks after the user's mail. The organise agent runs every 30 minutes and moves new mail out of the inbox into folders. The report agent builds a morning report and keeps the user's to-dos. With an iCloud account, both agents also keep the calendar in step with the mail. The app has one user today, but every row carries a user so that it can have more.

## Gotchas

- **Never store a mail body.** The database holds mail headers and what the agents write. A job that needs a body reads it from IMAP.
- **Data access.** Read and write a user's rows only through their `UserScope` (`db/scope-to.ts`): `getUserScope(session)` in a request, the scope that `makeUserCronHandler` gives each user in a cron, and the token's scope in a capture. `getUserScope` takes an `AssistantSession`, which only `verifiedSession` in `auth/verified-session.ts` makes. So a user id taken from a request does not type-check. `getUserScope` reads the user from the session's private field, and an object that only claims to be a session makes it throw. Row-level security is only the second guard, and the table owner bypasses it, so still filter every query by `user_id`; for one mail account, use `ownAccount`. A new table with `user_id` needs a grant and a policy in its migration. Lint and `db/scope-to.test.ts` hold the rest.
- **A test can hang.** PGlite has one session, so in a test an owner query awaited inside an open scoped transaction waits forever. Production allows it.
- **Never test against a real mail account or calendar.** Use `createFakeMailServer` and `createFakeCalendarServer`.
- **Mail is never lost.** No tool deletes or sends mail; the agents only move it. The IMAP connector never sends CLOSE or a plain EXPUNGE and never calls imapflow's `messageMove`. When a failed move leaves a duplicate, the app keeps it, because a wrong guess at which mail is the copy would remove mail.
- **Providers lock accounts after many bad logins.** A run never retries a refused password, and a page view never records a refused login.
- **Guardrails live in the tools, not in the prompts.** The main agents never see a mail's text or an event's notes. They see headers and what the reader sub-agent (`agent/mail/read-mail-with-reader.ts`) says about each mail.
- **Keep the agents' instructions short.** `organise-task.ts` and `report-task.ts` give the goal and the facts the agent cannot see, and leave the rest to the model. The organise agent is asked for an empty inbox, because one mail left there costs a model call every 30 minutes. When the way the two agents work together changes, change `MAIL_AGENTS_OVERVIEW`.
- **Every change an agent makes writes one `agent_actions` row** with its reason and what it replaced. The activity page and undo read these rows. Undo never deletes mail.
- **A report preview changes nothing.** Apart from its `agent_runs` row and its own `morning_report_previews` row, it writes nothing: no report, no `agent_actions`, no to-do change, no mail marked read, no calendar change and no push.
- **To-dos.** A delete is soft: every read, and every change by the user or an agent, leaves out rows whose `deleted_at` is set. The user wins: an agent never changes a field listed in `user_edited_fields`.
- **A mail's images load only through `/api/mail-image`.** The mail frame has an opaque origin, so it sends no session cookie: the signed link (`make-mail-image-links.ts`) is the only check on that path. Keep the frame's CSP to that one image source, and let no other path through the proxy without a session.
- **The capture token.** `POST /api/todos/capture` is the one route that takes no session. Never log its token or put it in a URL.
- **Dates.** Write every date and time on a page with `useDateLocale()` on the client or `getDateLocale()` on the server. A client component never formats a date with Intl, because Safari writes different text and hydration fails. A new style of date goes into `make-date-locale.ts`.
- **Crons.** Build a new cron with `makeUserCronHandler` under `src/app/api/cron/`, list it in `vercel.json`, and schedule it on :00 or :30, so that every cron shares one wake-up of the free-plan Neon compute.

## Working locally

- **Ports.** The app is `node ../../scripts/get-worktree-port.mjs 300`, its PGlite database `… 2533`. Google and Microsoft OAuth accept only `https://assistant.qingqi.dev` and `http://localhost:3000` as callbacks. To connect such an account locally, stop `apps/web` and run `vercel env run -e development -- env ASSISTANT_PORT=3000 pnpm dev`, which also loads the client ids.
- **Local database.** Unless `ASSISTANT_DATABASE_URL` is set, `pnpm dev` keeps a PGlite database in `.assistant-db/`, with one dev user and local secrets. Delete it to start over, and when a database from before `0000_baseline` fails to migrate.
- **Sign in from a coding agent.** To sign in from a coding agent such as Claude Code, run `pnpm --filter assistant assistant:session` while `pnpm dev` is running, and set the cookie it prints on `http://localhost`. On a LAN host the cookie must be Secure.
- **Sign-up and recovery are off** until the user turns them on. A lost passkey needs a passkey row written by hand. Under `pnpm dev`, emails go to `.assistant-mail/`, or to `ASSISTANT_EMAIL_DIR`. On Vercel without Redis, the sign-in rate limits refuse every request.
- **Push** needs both VAPID env vars. The service worker registers only in a production build, so push cannot be tried under `pnpm dev`.
- **Vercel.** Run `vercel link --project assistant --scope tuja-labs --yes` in `apps/assistant` once; the repo root is linked to `qingqi-dev`. A changed variable reaches production only with a new build, and the `ignoreCommand` cancels a Redeploy of a commit that did not change the app, so merge a change under `apps/assistant` instead.
- **Migrations.** Run `pnpm assistant:generate` after a change to `db/schema.ts`; for SQL that drizzle cannot generate, `pnpm exec drizzle-kit generate --custom --name <name>`. A renamed field of a type stored in a `jsonb` column, such as `MorningReportContent`, needs a migration that renames the key in the stored rows: drizzle sees no change, and old rows crash the code that reads them. Vercel runs migrations on preview and production builds. Previews use the Neon branch `preview`, which `assistant-reset-preview-db.yml` copies from production every day without sign-in sessions, capture tokens, mail accounts and push subscriptions.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
