import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { harnessKeys, OFF } from "@tuja/agent-harness/harness-keys";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { z } from "zod";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { apiKeys } from "#src/api-keys/api-keys-schema.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { changeProject, inProject } from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { currentValues } from "#src/values/current-values.ts";
import { saveValues } from "#src/values/save-values.ts";
import { harnessValues } from "#src/values/values-schema.ts";
import { agentAnswer } from "./agent-answer.ts";
import { registeredAgents as agentsTable } from "./registered-agents-schema.ts";
import { registeredAgents } from "./registered-agents.ts";

const MINE = "00000000-0000-4000-8000-00000000000a";
const THEIRS = "00000000-0000-4000-8000-00000000000b";
const AGENT = "support";
const APP = "My shop";

const definition: z.input<typeof agentDefinition> = {
  name: "Support",
  model: { options: ["small", "large"], default: "small" },
  prompt: [
    { id: "role", title: "Role", text: "You help." },
    { id: "refunds", title: "Refunds", text: "Refunds take {{days}} days." },
  ],
  tools: [
    { name: "find_order", description: "Finds an order." },
    { name: "refund", description: "Pays an order back." },
  ],
};

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(projects).values([{ id: MINE }, { id: THEIRS }]);
});

afterEach(async () => {
  await db.close();
});

function register(projectId: string, given = definition, app = APP) {
  return changeProject(db, projectId, (scope) =>
    registeredAgents.register(scope, app, AGENT, agentDefinition.parse(given)),
  );
}

function edit(projectId: string, key: string, value: string) {
  return changeProject(db, projectId, (scope) =>
    saveValues(scope, AGENT, [{ key, value }]),
  );
}

function read(projectId: string, app = APP) {
  return inProject(db, projectId, async (scope) => {
    const harness = await registeredAgents.find(scope, app, AGENT);
    return harness && agentAnswer(harness, await currentValues(scope, AGENT));
  });
}

describe("an agent that an app registers", () => {
  it("answers with the words that it was registered with", async () => {
    await register(MINE);

    expect(await read(MINE)).toMatchObject({
      model: "small",
      prompt: "You help.\n\nRefunds take {{days}} days.",
      tools: [
        { name: "find_order", description: "Finds an order." },
        { name: "refund", description: "Pays an order back." },
      ],
    });
  });

  it("keeps the user's edits when the app registers it again, and follows its new parts", async () => {
    await register(MINE);
    await edit(MINE, harnessKeys.prompt("role"), "You help kindly.");
    await register(MINE, {
      ...definition,
      prompt: [
        { id: "role", title: "Role", text: "You help fast." },
        { id: "tone", title: "Tone", text: "Be brief." },
      ],
    });

    expect((await read(MINE))?.prompt).toBe("You help kindly.\n\nBe brief.");
  });

  it("keeps every value that the project had before the first registration", async () => {
    const before = {
      [harnessKeys.model]: "large",
      [harnessKeys.prompt("role")]: "Edited.",
      [harnessKeys.prompt("dropped")]: "A part that is gone.",
      [harnessKeys.toolEnabled("refund")]: OFF,
    };
    for (const [key, value] of Object.entries(before)) {
      await edit(MINE, key, value);
    }
    await register(MINE);

    expect((await read(MINE))?.values).toMatchObject(before);
  });

  it("leaves a section that only the app's code can place to the app", async () => {
    await register(MINE, {
      ...definition,
      prompt: [
        { id: "role", title: "Role", text: "You help.{{note}}" },
        {
          id: "browser",
          title: "Browser",
          text: "You have a browser.",
          insertedAs: { name: "note", before: "\n- " },
        },
        {
          id: "map",
          title: "Map",
          text: "This is a map.",
          condition: "Only for a map",
        },
      ],
    });
    const answer = await read(MINE);

    expect(answer?.prompt).toBe("You help.{{note}}");
    expect(answer?.values).toMatchObject({
      [harnessKeys.prompt("browser")]: "You have a browser.",
      [harnessKeys.prompt("map")]: "This is a map.",
    });
  });

  it("leaves out a tool that the user turned off", async () => {
    await register(MINE);
    await edit(MINE, harnessKeys.toolEnabled("refund"), OFF);

    expect((await read(MINE))?.tools.map(({ name }) => name)).toEqual([
      "find_order",
    ]);
  });

  it("keeps a tool off in a sub-agent when the app stops listing the tool for the agent itself", async () => {
    const withSubagent = {
      ...definition,
      subagents: [
        {
          id: "clerk",
          name: "Clerk",
          model: definition.model,
          prompt: definition.prompt,
          tools: ["find_order", "refund"],
        },
      ],
    };
    await register(MINE, withSubagent);
    await edit(MINE, harnessKeys.toolEnabled("refund"), OFF);
    await register(MINE, { ...withSubagent, tools: [] });

    expect((await read(MINE))?.subagents[0].tools).toEqual(["find_order"]);
  });

  it("goes back to the default model when the app no longer offers the chosen one", async () => {
    await register(MINE);
    await edit(MINE, harnessKeys.model, "large");
    await register(MINE, {
      ...definition,
      model: { options: ["tiny", "small"], default: "small" },
    });

    expect((await read(MINE))?.model).toBe("small");
  });

  it("is out of reach of another project", async () => {
    await register(MINE);

    expect(await read(THEIRS)).toBeUndefined();
    expect(
      await changeProject(db, THEIRS, (scope) =>
        registeredAgents.remove(scope, AGENT),
      ),
    ).toBe(false);
    expect(await read(MINE)).toBeDefined();
  });

  it("is out of reach of another app in the same project", async () => {
    await register(MINE);
    await edit(MINE, harnessKeys.prompt("role"), "You help kindly.");

    expect(await read(MINE, "My blog")).toBeUndefined();
    expect(await register(MINE, definition, "My blog")).toBe("other_app");
    expect((await read(MINE))?.prompt).toContain("You help kindly.");
  });

  describe("once the user deleted it", () => {
    beforeEach(async () => {
      await register(MINE);
      await edit(MINE, harnessKeys.prompt("role"), "You help kindly.");
      await changeProject(db, MINE, (scope) =>
        registeredAgents.remove(scope, AGENT),
      );
    });

    it("is out of reach until the user restores it, with the edits", async () => {
      expect(await read(MINE)).toBeUndefined();
      expect(await inProject(db, MINE, registeredAgents.list)).toEqual([]);

      await changeProject(db, MINE, (scope) =>
        registeredAgents.restore(scope, AGENT),
      );

      expect((await read(MINE))?.prompt).toContain("You help kindly.");
    });

    it("comes back with the edits when its app registers it again", async () => {
      expect(await register(MINE)).toBe("registered");

      expect((await read(MINE))?.prompt).toContain("You help kindly.");
    });
  });

  it("cannot be erased by the role of the app", async () => {
    await register(MINE);

    for (const table of [harnessValues, agentsTable, apiKeys]) {
      await expect(
        changeProject(db, MINE, ({ tx }) => tx.delete(table)),
      ).rejects.toThrow();
    }
    expect(await read(MINE)).toBeDefined();
  });
});

describe("an API key", () => {
  it("opens only its own project and app, and nothing while it is deleted", async () => {
    const now = new Date();
    const access = { projectId: MINE, app: APP };
    const key = await changeProject(db, MINE, (scope) =>
      apiKeyStore.create(scope, APP),
    );
    if (key === null) throw new Error("No key was made.");
    const [{ id }] = await inProject(db, MINE, apiKeyStore.list);

    expect(await apiKeyStore.accessOf(db, key, now)).toEqual(access);
    expect(await apiKeyStore.accessOf(db, `${key}x`, now)).toBeNull();

    await changeProject(db, THEIRS, (scope) => apiKeyStore.remove(scope, id));
    expect(await apiKeyStore.accessOf(db, key, now)).toEqual(access);
    await changeProject(db, MINE, (scope) => apiKeyStore.remove(scope, id));
    expect(await apiKeyStore.accessOf(db, key, now)).toBeNull();
    await changeProject(db, THEIRS, (scope) => apiKeyStore.restore(scope, id));
    expect(await apiKeyStore.accessOf(db, key, now)).toBeNull();
    await changeProject(db, MINE, (scope) => apiKeyStore.restore(scope, id));
    expect(await apiKeyStore.accessOf(db, key, now)).toEqual(access);
  });
});
