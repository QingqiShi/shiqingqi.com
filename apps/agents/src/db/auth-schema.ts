import { makeAuthTables } from "@tuja/server-auth/make-auth-tables";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "#src/projects/projects-schema.ts";

/** A person who may sign in. `maySignUp` lets only one address sign up. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  /** The address that signed up, lower-case and confirmed. A lost passkey is recovered through it. */
  email: text("email").notNull().unique(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** The sign-in tables that every app has. */
export const { emailCodes, signUps, recoveries, passkeys, sessions } =
  makeAuthTables(() => users.id);

export const authSchema = {
  users,
  passkeys,
  sessions,
  emailCodes,
  signUps,
  recoveries,
};
