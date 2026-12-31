# Agents

In Agents (智能体), a person reads the prompt, tools, skills and sub-agents of their AI agents, and edits their wording. The words, and the choice of models, are only in this app's database. The code of the app that runs an agent decides which parts it has.

An app registers its agents through the public API (`src/integration`, `/api/v1/`), which `public/integrate.md` documents. The apps of this repository do that too: each describes its agents in `src/harnesses.ts`, has their default values in its `agents` folder, and registers them in its production build with `pnpm agents:register`. It reads the values through `@tuja/agent-harness`.

## Change the words of an agent of this repository

The user changes the values in the console. When the user asks you for a change, choose by whether the new words need new code:

- **Words, a model or a switch alone**: write to the deployed database, with no PR. Read the newest row of the key in `harness_values` where `project_id` is `FIRST_PARTY_PROJECT_ID` (`src/projects/first-party-project-id.ts`), change that value, and insert it as a new row with the same `project_id`, `agent_id` and `key`. The trip assistant uses it within half a minute, and the fund from its next session.
- **Words of a part that is new in the code**: add `apps/<app>/agents/<agent>/<key>.md` in the PR of that code. The build of the app registers the part with that text.
- **Words of an existing part that must change with the code**: change the file in the PR, and write the row to the deployed database once the PR is deployed. A registration never replaces a value that is there, because the user may have edited it.

The repository is public. The files hold the default words, not what the user wrote in the console. Before you copy a deployed text into a file, ask the user when it says something private, such as about their fund.

A `{{name}}` in a text stands for what only the code knows, such as a limit. The code that reads the text fills it in.

## Gotchas

- `src/_generated/harnesses.json` lists the parts of the agents. `pnpm codegen:harnesses` makes it from the code of the other apps: it runs `harnesses()` in the `src/harnesses.ts` of each app in `src/harnesses/codegen/collect-harnesses.mts`. Run it again after you change an agent while `pnpm dev` runs here.
- `packages/agent-harness/src/_generated/default-values.json` holds the texts of the `agents` folders. An app without `AGENTS_API_KEY`, such as a local one, a test or a preview, uses them and registers nothing. With the key, an app that gets no answer refuses to run its agent, and its production build fails when it cannot register. The build registers last, so a build that fails changes nothing.
- To add the agents of another app, write its `src/harnesses.ts` and `agents` folder, make its code apply `readHarnessValues`, copy `agents:register`, `src/harnesses.test.ts` and the step in `vercel.json` from `apps/fund`, and give its production environment a key, as `public/integrate.md` says.
- In `turbo.json`, `build` depends on `transit` and not on `^build`: a change to another app's agents then builds this app again, without a build of that app.
- A prompt section that the code can leave out has a `condition` in the code, next to the code that leaves it out. The console shows it. Without it, the user takes the section for a part that the agent always reads.
- The key of a part, such as `prompt/role`, finds its value. When you rename a key in the code or take away an option such as a model, add a file for the new key.
- Every value belongs to a project, and so does every user. The agents of this repository are in the project `FIRST_PARTY_PROJECT_ID`. Read rows only in `inProject` and change them only in `changeProject` (`src/projects/in-project.ts`), and take the project from the session, never from a request. Row-level security is the second guard, and the owner of the tables bypasses it, so each query also names the project.
- Anyone can sign up, and gets a project of their own. Only the address in `AGENTS_OWNER_EMAIL` gets `FIRST_PARTY_PROJECT_ID`. When a user deletes the account, their project goes with it, but never that one. Treat the texts and names of an agent as input from a stranger.
- A visitor who is not signed in sees `src/home-page` at `/`, and the console is at the same address after sign-in. The home page is the only page that search engines may list.
- `public/integrate.md` is what people and their coding agents read to connect an app. Apps that you cannot change call the API, so only add to what it accepts and answers, and update the guide in the same PR.
- Only the project `FIRST_PARTY_PROJECT_ID` can register an agent with the id of an agent of this repository. A version of this app from before projects reads a value by the agent's id alone, so after a rollback Paper Fund would read the words of another project. For the same reason, never roll back to a version from before `0007_projects`.
- The table `harness_values` is also the history that the user sees. Never update or delete a row. The one exception is an agent that an app registered: a user can delete it, and its rows go with it.
- The other apps send no `Referer`, so `src/proxy.ts` lets every request under `/api/values/` and `/api/v1/` through. A new route there must check the read secret, or be an `apiRoute`, which checks the API key. The one exception is `/api/v1/keys`.
- A coding agent asks for an API key at `/api/v1/keys`, with a script that it writes itself: the guide offers no script, because many agents may not run code that they download. The key is in `key_requests` and opens nothing until a signed-in person approves it on `/connect/<id>`, which moves it to `api_keys`. A key opens only the agents that a key with the same `app` registered, so give Paper Fund and Trip Planner a key each, and keep the name when you replace one. Keep that approval: the request for a key needs no sign-in, so a key that worked at once would let a stranger write to an account.

## Working locally

- Print the app's port with `node ../../scripts/get-worktree-port.mjs 600`, and the port of its PGlite database with `node ../../scripts/get-worktree-port.mjs 2933`.
- `pnpm dev` keeps the database in `.agents-db/`. Delete that folder to start over, or after you generate a migration again.
- To sign in from a coding agent such as Claude Code, run `pnpm --filter agents agents:session` while `pnpm dev` runs, and set the cookie on `http://localhost`.
- A local sign-up finds its code in `.agents-mail/`.
- To make another local app read this app's values, start it with `AGENTS_APP_URL` set to this app's local URL and `AGENTS_READ_SECRET` set to the value in `src/db/dev/run-with-local-agents.ts`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
