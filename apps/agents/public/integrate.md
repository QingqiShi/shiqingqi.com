# Connect an app to Agents

Agents (https://agents.qingqi.dev) keeps the words and settings of your AI agents outside your code: the system prompt, the descriptions of the tools, the skills, the sub-agents, and the choice of model. A person edits them on the site, and your app reads the newest version when it runs an agent. No deployment is needed.

Your app still calls the model and runs the tools itself. Agents never sees a conversation, and it never needs the key of your model provider.

There is no library to install. You need an API key and two HTTP requests:

1. **Get a key.** A coding agent does this with one command, and a person approves the key once.
2. **Register** each agent when your app deploys: `PUT /api/v1/agents/<id>`.
3. **Read** the agent when your app runs it: `GET /api/v1/agents/<id>`.

A coding agent can do all of this. The person only opens one link and approves.

## 1. Get a key

Save this script outside your repository, read it, and run it in the folder of your app. It needs Node.js 20 or later. It saves the key without printing it, so the key never shows in a conversation or a log.

```bash
curl -fsS https://agents.qingqi.dev/new-key.mjs -o /tmp/new-key.mjs
```

Tell it where the key goes. `--save-to` adds `AGENTS_API_KEY` to a file that Git ignores. The command after `--` gets the key on its standard input, so any tool that stores a secret can take it. You can use both at once:

```bash
node /tmp/new-key.mjs --app "My shop" --save-to .env.local -- vercel env add AGENTS_API_KEY --environment production --sensitive --yes
```

The script prints a link and the last four characters of the key. **Give both to the person right away, and go on with the steps below.** The person opens the link, signs in or signs up, checks that the page shows the same characters, and approves.

Until then, each request with the key gets status 403, with the link again as `approveUrl`. Deploy the app after the approval. An approval link works for 7 days. After that, run the script again.

Send the key with each request as `Authorization: Bearer $AGENTS_API_KEY`. Keep it on the server. Never put it in code that a browser loads, and never commit it.

**A key opens only the agents of its own app**, which is the name after `--app`. Use one key for each app. To replace a key, ask for a new one with the same name, and it opens the same agents.

A person can also make a key by hand at https://agents.qingqi.dev/connect.

## 2. Register an agent

Move the prompt and the tool descriptions of the agent out of the code that runs it, into a script that sends them. Run the script on each deployment.

```ts
const definition = {
  name: "Support assistant",
  app: "My shop",
  purpose: "Answers questions about orders",
  model: {
    options: ["claude-sonnet-5-6", "claude-opus-5-6"],
    default: "claude-sonnet-5-6",
  },
  prompt: [
    { id: "role", title: "Role", text: "You help the customers of My Shop." },
    { id: "refunds", title: "Refunds", text: "Refunds take {{days}} days." },
  ],
  tools: [
    {
      name: "find_order",
      description: "Finds an order by its number.",
      input: {
        type: "object",
        properties: { number: { type: "string" } },
        required: ["number"],
      },
    },
  ],
};

const response = await fetch(
  "https://agents.qingqi.dev/api/v1/agents/support-assistant",
  {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${process.env.AGENTS_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(definition),
  },
);
if (!response.ok) throw new Error(await response.text());
```

**Registering again never undoes an edit.** The words in the definition apply only to a part that is new. The parts themselves always follow the definition: a section, tool or skill that you take out is gone from the agent. To give a part new words from code, give it a new id or name.

The answer is `{ "id", "url" }`. A person edits the agent at that URL. When another app in the account has an agent with the same id, the answer is 409. An invalid definition gets status 400 with `issues`, and each issue has the `path` of the field and a `message`.

### The fields

| Field        | Needed | What it is                                                                                                            |
| ------------ | ------ | --------------------------------------------------------------------------------------------------------------------- |
| `name`       | yes    | The name of the agent on the site.                                                                                    |
| `app`        | no     | The app that runs it.                                                                                                 |
| `purpose`    | no     | What the agent does, in a few words.                                                                                  |
| `model`      | yes    | `options`: the models that your code can run. `default`: the one to start with.                                       |
| `runs`       | no     | When the agent runs.                                                                                                  |
| `isHelper`   | no     | `true` for an agent that does one small job. The site lists it apart.                                                 |
| `effort`     | no     | The same shape as `model`, for a reasoning effort such as `low` or `high`.                                            |
| `prompt`     | yes    | The sections of the system prompt, in order: `id`, `title`, `text`.                                                   |
| `tools`      | no     | `name`, `description`, and `input` with the JSON Schema of the input.                                                 |
| `toolGroups` | no     | Groups of tools on the site, for an agent with many tools: `id`, `name`, `tools` with the names of the tools.         |
| `skills`     | no     | Longer instructions that the agent loads when it needs them: `name`, `description`, `body`.                           |
| `subagents`  | no     | `id`, `name`, `model`, `prompt`, and if you use them `description`, `effort` and `tools` with the names of the tools. |

`name`, `app`, `purpose`, `runs`, `title`, `about` and `condition` show only on the site. Each one is a text, or `{ "en": "…", "zh": "…" }` for the two languages of the site.

An id, and the name of a tool or skill, has letters, digits, `_`, `-`, `.` and `:`, and at most 100 characters.

### Parts that your code places or controls

Most agents need none of these fields.

- A section can have a `condition`, which says when the agent reads it, such as "Only when the customer has an order".
- A section can have `insertedAs: { "name": "note", "before": "\n- " }`. Your code then puts it in place of `{{note}}` in another text, with `before` in front of it.
- A tool can have `about` in place of `description`, when someone else writes its description, such as the maker of the model.
- A tool can have `alwaysOn: true`, when your code cannot leave it out. The site then shows no switch for it.

The `prompt` in the answer leaves out a section with a `condition` or `insertedAs`. Read its text from `values`, and let your code add it.

## 3. Read the agent when it runs

```ts
let last;

async function readAgent() {
  try {
    const response = await fetch(
      "https://agents.qingqi.dev/api/v1/agents/support-assistant",
      {
        headers: { Authorization: `Bearer ${process.env.AGENTS_API_KEY}` },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) throw new Error(`status ${response.status}`);
    last = await response.json();
  } catch (error) {
    if (!last) throw error;
    console.error("Agents did not answer, so the last version is used.", error);
  }
  return last;
}
```

The answer holds only what applies now:

```json
{
  "id": "support-assistant",
  "model": "claude-sonnet-5-6",
  "prompt": "You help the customers of My Shop.\n\nRefunds take {{days}} days.",
  "tools": [
    { "name": "find_order", "description": "Finds an order by its number." }
  ],
  "skills": [],
  "subagents": [],
  "values": {
    "model": "claude-sonnet-5-6",
    "prompt/role": "You help the customers of My Shop.",
    "prompt/refunds": "Refunds take {{days}} days.",
    "tool/find_order/description": "Finds an order by its number."
  }
}
```

- `prompt` is the whole system prompt. A section that a person emptied is left out.
- `tools` and `skills` leave out what a person turned off. **Give the model only the tools that are in the answer**, with the description from the answer and the input schema from your code.
- `values` has every text and setting by its key, for an app whose code puts the prompt together itself. It also has the parts that a person turned off, and `tool/<name>/enabled` or `skill/<name>/enabled` is then `off`. Most apps do not need it.
- `model` is always one of the options in your definition.

Use the answer in the request to your model. For example, with the Anthropic SDK:

```ts
const agent = await readAgent();
const response = await anthropic.messages.create({
  model: agent.model,
  system: agent.prompt.replaceAll("{{days}}", "14"),
  tools: agent.tools.map(({ name, description }) => ({
    name,
    description,
    input_schema: inputSchemas[name],
  })),
  max_tokens: 4096,
  messages,
});
```

### Values that only your code knows

Write `{{days}}` in a text for a value that your code fills in, such as a limit or a date. Agents returns it unchanged, and the site tells the person to leave it as it is.

### How often to read

Read once per run of the agent, or keep the answer for about 30 seconds in a busy app. When Agents does not answer, use the version that you read last.

## Remove an agent

`DELETE /api/v1/agents/<id>` deletes an agent of the app with its texts and their history. This cannot be undone. A person can do the same on the site.

## Limits

| What                         | Limit                                                         |
| ---------------------------- | ------------------------------------------------------------- |
| Requests                     | 300 a minute. Above it, the answer is 429 with `Retry-After`. |
| New keys                     | 20 an hour from one address                                   |
| Agents                       | 50                                                            |
| One definition               | 1 MB                                                          |
| One text                     | 50,000 characters                                             |
| All texts with their history | 20 MB                                                         |

## Check that it works

1. Run the registration script. Status 403 means that the person has not approved the key yet.
2. Give the person the `url` from the answer. They change a word of the prompt there and save it.
3. Run the agent, and check that the request to your model has the new word.
