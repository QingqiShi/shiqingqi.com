# Agents

In Agents (智能体), the user reads the prompt, tools, skills and sub-agents of every AI agent in the user's other apps, and edits their wording. This app stores the edits. The other apps read them through `@tuja/agent-harness`.

## Gotchas

- `src/_generated/harnesses.json` describes the agents. `pnpm codegen:harnesses` makes it from the code of the other apps: it runs `harnesses()` in the `src/harnesses.ts` of each app in `src/harnesses/codegen/collect-harnesses.mts`. Run it again after you change an agent while `pnpm dev` runs here.
- To add the agents of another app, write its `src/harnesses.ts`, make its code apply `readHarnessEdits`, add it to `APPS` in `collect-harnesses.mts`, and add it to `devDependencies`, so that a change to its agents deploys this app again.
- In `turbo.json`, `build` depends on `transit` and not on `^build`: a change to another app's agents then builds this app again, without a build of that app.
- The key of a part, such as `prompt/role`, finds the user's edit. A renamed key loses the edit.
- The table `harness_edits` is also the history that the user sees. Never update or delete a row: a new row with a null value goes back to the text in the code.
- `GET /api/edits/[agentId]` answers from Next's data cache. Code that writes edits must call `clearCachedEdits` (`src/edits/read-cached-edits.ts`), or the other apps get the old edits for up to an hour.
- The other apps send no `Referer`, so `src/proxy.ts` lets every request under `/api/edits/` through. A new route under that path must check the read secret itself.

## Working locally

- Print the app's port with `node ../../scripts/get-worktree-port.mjs 600`, and the port of its PGlite database with `node ../../scripts/get-worktree-port.mjs 2933`.
- `pnpm dev` keeps the database in `.agents-db/`. Delete that folder to start over, or after you generate a migration again. Delete `.next/` with it, because the cached answers of `GET /api/edits/[agentId]` are there.
- To sign in from a coding agent such as Claude Code, run `pnpm --filter agents agents:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- A local sign-up finds its code in `.agents-mail/`.
- To make another local app read this app's edits, start it with `AGENTS_APP_URL` set to this app's local URL and `AGENTS_READ_SECRET` set to the value in `src/db/dev/run-with-local-agents.ts`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
