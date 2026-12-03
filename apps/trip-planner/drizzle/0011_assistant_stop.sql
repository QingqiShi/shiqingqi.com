ALTER TABLE "assistant_conversations" ADD COLUMN "stopped_turn_id" uuid;--> statement-breakpoint
-- Asks a running turn of the viewer to stop. The turn finds its id in the
-- row and ends itself; the column names the turn, so that it never stops a
-- later one. The turn then keeps its lock for 15 seconds at most, so that a
-- turn whose server is gone frees the segment too. False when that turn does
-- not hold the segment.
CREATE FUNCTION "public"."assistant_stop_turn"("conversation" uuid, "turn" uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ WITH "stopped" AS (UPDATE "public"."assistant_conversations" AS "row" SET "stopped_turn_id" = "row"."turn_id", "turn_expires_at" = LEAST("row"."turn_expires_at", pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => 15)) WHERE "row"."id" = "assistant_stop_turn"."conversation" AND "row"."user_id" = public.trips_viewer_id() AND "row"."turn_expires_at" > pg_catalog.clock_timestamp() AND "row"."turn_id" = "assistant_stop_turn"."turn" RETURNING 1) SELECT EXISTS (SELECT 1 FROM "stopped") $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."assistant_stop_turn"(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."assistant_stop_turn"(uuid, uuid) TO "trips_app";
