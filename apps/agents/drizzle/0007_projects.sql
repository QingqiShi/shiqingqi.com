CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The agents of this repository. Everything that was saved before is theirs.
INSERT INTO "projects" ("id") VALUES ('00000000-0000-4000-8000-000000000001');--> statement-breakpoint
DROP INDEX "harness_values_newest_idx";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "project_id" uuid;--> statement-breakpoint
UPDATE "users" SET "project_id" = '00000000-0000-4000-8000-000000000001';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "project_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "harness_values" ADD COLUMN "project_id" uuid DEFAULT '00000000-0000-4000-8000-000000000001' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "harness_values" ADD CONSTRAINT "harness_values_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "harness_values_newest_idx" ON "harness_values" USING btree ("project_id","agent_id","key","id" DESC NULLS FIRST);--> statement-breakpoint
-- The role that the app takes for one transaction (`inProject`). Row-level
-- security shows it only the rows of the project in `agents.project_id`, and
-- it can only add values, because the older ones are the history. The owner of
-- the tables, which runs migrations and sign-in, is not limited.
CREATE ROLE "agents_app" NOLOGIN NOBYPASSRLS;--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format('GRANT "agents_app" TO %I', current_user);
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "agents_app";--> statement-breakpoint
-- An unset setting reads as NULL, or as '' on a pooled connection that had it
-- before. Both give NULL, which matches no row.
CREATE FUNCTION "public"."agents_project_id"() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT nullif(pg_catalog.current_setting('agents.project_id', true), '')::pg_catalog.uuid $$;--> statement-breakpoint
ALTER TABLE "harness_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON "harness_values" TO "agents_app";--> statement-breakpoint
CREATE POLICY "project_reads" ON "harness_values" AS PERMISSIVE FOR SELECT TO "agents_app" USING ("project_id" = public.agents_project_id());--> statement-breakpoint
CREATE POLICY "project_adds" ON "harness_values" AS PERMISSIVE FOR INSERT TO "agents_app" WITH CHECK ("project_id" = public.agents_project_id());
