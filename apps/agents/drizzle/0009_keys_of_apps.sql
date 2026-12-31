-- An earlier version of this migration ran on the preview database. It made
-- "key_requests" and "api_keys"."app", so both can be there already.
CREATE TABLE IF NOT EXISTS "key_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"app" text NOT NULL,
	"ending" text NOT NULL,
	"key_hash" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "key_requests_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "app" text;--> statement-breakpoint
UPDATE "api_keys" SET "app" = 'My app' WHERE "app" IS NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "app" SET DEFAULT 'My app';--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "app" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "registered_agents" ADD COLUMN "app" text DEFAULT 'My app' NOT NULL;--> statement-breakpoint
-- The approval of a key runs in the project that gets it, and moves the row to
-- "api_keys". A request belongs to no project, so no policy can guard it.
GRANT SELECT, DELETE ON "key_requests" TO "agents_app";
