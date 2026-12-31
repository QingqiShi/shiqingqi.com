CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"ending" text NOT NULL,
	"key_hash" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "registered_agents" (
	"project_id" uuid NOT NULL,
	"agent_id" text NOT NULL,
	"harness" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registered_agents_project_id_agent_id_pk" PRIMARY KEY("project_id","agent_id")
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registered_agents" ADD CONSTRAINT "registered_agents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_keys_project_idx" ON "api_keys" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "registered_agents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "api_keys" TO "agents_app";--> statement-breakpoint
CREATE POLICY "project_uses" ON "api_keys" AS PERMISSIVE FOR ALL TO "agents_app" USING ("project_id" = public.agents_project_id()) WITH CHECK ("project_id" = public.agents_project_id());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "registered_agents" TO "agents_app";--> statement-breakpoint
CREATE POLICY "project_uses" ON "registered_agents" AS PERMISSIVE FOR ALL TO "agents_app" USING ("project_id" = public.agents_project_id()) WITH CHECK ("project_id" = public.agents_project_id());--> statement-breakpoint
-- A user can delete an agent that they registered, with its history. The
-- agents of this repository are never registered, so theirs stays for good.
GRANT DELETE ON "harness_values" TO "agents_app";--> statement-breakpoint
CREATE POLICY "project_deletes" ON "harness_values" AS PERMISSIVE FOR DELETE TO "agents_app" USING ("project_id" = public.agents_project_id() AND EXISTS (SELECT 1 FROM "registered_agents" WHERE "registered_agents"."project_id" = "harness_values"."project_id" AND "registered_agents"."agent_id" = "harness_values"."agent_id"));
