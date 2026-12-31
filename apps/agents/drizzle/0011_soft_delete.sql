ALTER TABLE "harness_values" DROP CONSTRAINT "harness_values_project_id_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "api_keys" DROP CONSTRAINT "api_keys_project_id_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "registered_agents" DROP CONSTRAINT "registered_agents_project_id_projects_id_fk";
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "registered_agents" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "harness_values" ADD CONSTRAINT "harness_values_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_agents" ADD CONSTRAINT "registered_agents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- The role of the app can mark what a user deletes, and cannot erase it.
REVOKE DELETE ON "harness_values", "api_keys", "registered_agents" FROM "agents_app";--> statement-breakpoint
DROP POLICY "project_deletes" ON "harness_values";--> statement-breakpoint
GRANT UPDATE ("deleted_at") ON "api_keys" TO "agents_app";
