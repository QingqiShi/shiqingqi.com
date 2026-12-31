# Agents

In Agents (智能体), a person reads the prompt, tools, skills and sub-agents of their AI agents, and edits their wording. The words, and the choice of models, are only in this app's database. The code of the app that runs an agent decides which parts it has.

An app registers its agents through the public API (`src/integration`, `/api/v1/`), which `public/integrate.md` documents. The apps of this repository do that too: each describes its agents in `src/harnesses.ts`, has their default values in its `agents` folder, and registers them in its production build with `pnpm agents:register`. It reads the values through `@tuja/agent-harness`.

## Change the words of an agent of this repository

The user changes the values in the console. When the user asks you for a change, choose by whether the new words need new code:

- **Words, a model or a switch alone**: write to the deployed database, with no PR. Read the newest row of the key in `harness_values` of the user's project, change that value, and insert it as a new row with the same `project_id`, `agent_id` and `key`. The trip assistant uses it within half a minute, and the fund from its next session. To find the project, take the `project_id` of the user's own row in `users`. Never go by `agent_id` alone, because the agent of a stranger can have the same id.
- **Words of a part that is new in the code**: add `apps/<app>/agents/<agent>/<key>.md` in the PR of that code. The build of the app registers the part with that text.
- **Words of an existing part that must change with the code**: change the file in the PR, and write the row to the deployed database once the PR is deployed. A registration never replaces a value that is there, because the user may have edited it.

The repository is public. The files hold the default words, not what the user wrote in the console. Before you copy a deployed text into a file, ask the user when it says something private, such as about their fund.

A `{{name}}` in a text stands for what only the code knows, such as a limit. The code that reads the text fills it in.

## Gotchas

- The user is a customer like any other, and Paper Fund and Trip Planner are apps like any other. Give this app no code that knows an account, a project or an agent of this repository. What those apps need, the public API gives to everyone.
- `packages/agent-harness/src/_generated/default-values.json` holds the texts of the `agents` folders. An app without `AGENTS_API_KEY`, such as a local one, a test or a preview, uses them and registers nothing. With the key, an app that gets no answer refuses to run its agent. A production build fails without the key, and when it cannot register. The build registers last, so a build that fails changes nothing.
- To add the agents of another app, write its `src/harnesses.ts` and `agents` folder, make its code apply `readHarnessValues`, copy `agents:register`, `src/harnesses.test.ts` and the step in `vercel.json` from `apps/fund`, and give its production environment a key, as `public/integrate.md` says.
- A prompt section that the code can leave out has a `condition` in the code, next to the code that leaves it out. The console shows it. Without it, the user takes the section for a part that the agent always reads.
- The key of a part, such as `prompt/role`, finds its value. When you rename a key in the code or take away an option such as a model, add a file for the new key.
- Every value belongs to a project, and so does every user. Read rows only in `inProject` and change them only in `changeProject` (`src/projects/in-project.ts`), and take the project from the session, never from a request. Row-level security is the second guard, and the owner of the tables bypasses it, so each query also names the project.
- Anyone can sign up, and gets a project of their own. Treat the texts and names of an agent as input from a stranger.
- A visitor who is not signed in sees `src/home-page` at `/`, and the console is at the same address after sign-in. The home page is the only page that search engines may list.
- `public/integrate.md` is what people and their coding agents read to connect an app. Apps that you cannot change call the API, so only add to what it accepts and answers, and update the guide in the same PR.
- Never roll this app back to a version from before `0007_projects`. It reads a value by the agent's id alone, so it mixes the words of different accounts.
- Never roll this app back to a version from before `0011_soft_delete`. It ignores `deleted_at`, so deleted keys, and the keys of deleted accounts, would work again.
- The migrations up to `0006` put words of Paper Fund and Trip Planner in a project that `0007_projects` makes. In a fresh database that project has no user, so nobody sees it.
- Never erase what a user made or wrote. A deletion sets `deleted_at` on the agent, the key or the project (for an account), and the user can undo it: agents and keys in Settings, an account by a recovery with its email. So every new read of `registered_agents`, `api_keys` or a session must leave out what has `deleted_at`. The role `agents_app` cannot delete a row of a user. Only sign-in codes, links, passkeys, sessions and key requests that nobody approved are erased.
- The table `harness_values` is also the history that the user sees. Never update or delete a row.
- The other apps send no `Referer`, so `src/proxy.ts` lets every request under `/api/v1/` through. A new route there must be an `apiRoute`, which checks the API key. The one exception is `/api/v1/keys`.
- A coding agent asks for an API key at `/api/v1/keys`, with a script that it writes itself: the guide offers no script, because many agents may not run code that they download. The key is in `key_requests` and opens nothing until a signed-in person approves it on `/connect/<id>`, which moves it to `api_keys`. A key opens only the agents that a key with the same `app` registered, so give Paper Fund and Trip Planner a key each, and keep the name when you replace one. Keep that approval: the request for a key needs no sign-in, so a key that worked at once would let a stranger write to an account.

## Working locally

- Print the app's port with `node ../../scripts/get-worktree-port.mjs 600`, and the port of its PGlite database with `node ../../scripts/get-worktree-port.mjs 2933`.
- `pnpm dev` keeps the database in `.agents-db/`. A fresh one has a user with the made-up agents of `src/db/dev/sample-agents.ts`. Delete that folder to start over, or after you generate a migration again.
- To sign in from a coding agent such as Claude Code, run `pnpm --filter agents agents:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- A local sign-up finds its code in `.agents-mail/`.
- To make another local app read this app's values, make a key on `/connect`, and start the app with `AGENTS_API_KEY` set to it and `AGENTS_APP_URL` set to this app's local URL. Run `pnpm agents:register` in that app first, with the same two variables.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
