import type { AgentHarness } from "@tuja/agent-harness/types";
import {
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { FIRST_APP } from "#src/api-keys/app-name.ts";
import { projects } from "#src/projects/projects-schema.ts";

/** The agents that apps registered through the API, with their parts. The words of the parts are in `harness_values`. */
export const registeredAgents = pgTable(
  "registered_agents",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    agentId: text("agent_id").notNull(),
    /** The app whose key registered the agent. Only the keys of that app open it. */
    app: text("app").notNull().default(FIRST_APP),
    harness: jsonb("harness").$type<AgentHarness>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** When the user deleted it. The row stays, so that the user can restore it. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.agentId] })],
);

export const registeredAgentsSchema = { registeredAgents };
