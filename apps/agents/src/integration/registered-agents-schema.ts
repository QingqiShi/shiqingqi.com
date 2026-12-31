import type { AgentHarness } from "@tuja/agent-harness/types";
import {
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "#src/projects/projects-schema.ts";

/** The agents that apps registered through the API, with their parts. The words of the parts are in `harness_values`. */
export const registeredAgents = pgTable(
  "registered_agents",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    agentId: text("agent_id").notNull(),
    harness: jsonb("harness").$type<AgentHarness>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.agentId] })],
);

export const registeredAgentsSchema = { registeredAgents };
