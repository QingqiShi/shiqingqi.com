CREATE TABLE "assistant_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"media_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_files_size" CHECK (octet_length("assistant_files"."data") <= 8388608)
);
--> statement-breakpoint
ALTER TABLE "assistant_files" ADD CONSTRAINT "assistant_files_conversation_id_assistant_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."assistant_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_files_conversation_idx" ON "assistant_files" USING btree ("conversation_id");--> statement-breakpoint
-- The files of a segment: what a user attached or pasted, and each part
-- that the model read from one. As with the other assistant tables,
-- `trips_app` can only select, row-level security shows a file only to the
-- user of its segment, and the function below is the only way to add one.
GRANT SELECT ON "assistant_files" TO "trips_app";--> statement-breakpoint
ALTER TABLE "assistant_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "own_conversation" ON "assistant_files" AS PERMISSIVE FOR SELECT TO "trips_app" USING (EXISTS (SELECT 1 FROM "assistant_conversations" WHERE "assistant_conversations"."id" = "assistant_files"."conversation_id" AND "assistant_conversations"."user_id" = public.trips_viewer_id()));--> statement-breakpoint
-- Adds a file to a segment of the viewer, for the turn that holds the
-- segment, and gives the id of the file. NULL when that turn does not hold
-- the segment, or the viewer can no longer change its trip.
CREATE FUNCTION "public"."assistant_add_file"("conversation" uuid, "turn" uuid, "media_type" text, "data" bytea) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ INSERT INTO "public"."assistant_files" ("conversation_id", "media_type", "data") SELECT "row"."id", "assistant_add_file"."media_type", "assistant_add_file"."data" FROM "public"."assistant_conversations" AS "row" WHERE "row"."id" = "assistant_add_file"."conversation" AND "row"."user_id" = public.trips_viewer_id() AND "row"."turn_id" = "assistant_add_file"."turn" AND "row"."turn_expires_at" > pg_catalog.clock_timestamp() AND ("row"."trip_id" IS NULL OR public.assistant_viewer_edits("row"."trip_id")) RETURNING "id" $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."assistant_add_file"(uuid, uuid, text, bytea) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."assistant_add_file"(uuid, uuid, text, bytea) TO "trips_app";
