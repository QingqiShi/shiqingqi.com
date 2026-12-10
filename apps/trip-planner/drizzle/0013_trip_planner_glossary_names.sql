-- A conversation was called a segment in the database's functions, and a
-- change that the server turned down was `refused`; it is `denied` now. Trips,
-- ops and messages that are stored keep their old names and are read through
-- `src/trips/legacy` and `src/assistant/agent/upgrade-stored-message.ts`.
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_status";--> statement-breakpoint
UPDATE "assistant_changes" SET "status" = 'denied' WHERE "status" = 'refused';--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_status" CHECK ("status" IN ('applied', 'pending', 'accepted', 'skipped', 'undone', 'denied'));--> statement-breakpoint
-- Makes calls that open or end the conversations of one user in one trip run
-- one after the other until the transaction ends, so that the second sees the
-- conversation of the first and does not break `assistant_conversations_open_key`.
CREATE FUNCTION "public"."assistant_lock_conversations"("viewer" uuid, "trip" uuid) RETURNS void
LANGUAGE sql SET search_path = ''
AS $$ SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('assistant_conversations:' || "assistant_lock_conversations"."viewer"::text || ':' || "assistant_lock_conversations"."trip"::text, 0)) $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."assistant_lock_conversations"(uuid, uuid) FROM PUBLIC;--> statement-breakpoint
-- The open conversation of the viewer in a trip that the viewer can change; it
-- makes one when there is none. NULL for any other trip.
CREATE OR REPLACE FUNCTION "public"."assistant_current_conversation"("trip" uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_conversation uuid;
BEGIN
  IF the_viewer IS NULL OR NOT public.assistant_viewer_edits("assistant_current_conversation"."trip") THEN
    RETURN NULL;
  END IF;
  PERFORM public.assistant_lock_conversations(the_viewer, "assistant_current_conversation"."trip");
  SELECT "row"."id" INTO the_conversation FROM "public"."assistant_conversations" AS "row"
  WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = "assistant_current_conversation"."trip" AND "row"."ended_at" IS NULL;
  IF FOUND THEN
    RETURN the_conversation;
  END IF;
  INSERT INTO "public"."assistant_conversations" ("user_id", "trip_id", "started_at")
  VALUES (the_viewer, "assistant_current_conversation"."trip", pg_catalog.clock_timestamp())
  ON CONFLICT ("user_id", "trip_id") WHERE "ended_at" IS NULL AND "trip_id" IS NOT NULL DO NOTHING
  RETURNING "id" INTO the_conversation;
  IF the_conversation IS NULL THEN
    SELECT "row"."id" INTO the_conversation FROM "public"."assistant_conversations" AS "row"
    WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = "assistant_current_conversation"."trip" AND "row"."ended_at" IS NULL;
  END IF;
  RETURN the_conversation;
END
$$;--> statement-breakpoint
-- Ends the open conversation of the viewer in the trip, if any, and starts a new
-- one. With no trip, it starts a conversation for a trip that is not made
-- yet. NULL for a trip that the viewer cannot change.
CREATE OR REPLACE FUNCTION "public"."assistant_start_conversation"("trip" uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_conversation uuid;
BEGIN
  IF the_viewer IS NULL OR ("assistant_start_conversation"."trip" IS NOT NULL AND NOT public.assistant_viewer_edits("assistant_start_conversation"."trip")) THEN
    RETURN NULL;
  END IF;
  IF "assistant_start_conversation"."trip" IS NOT NULL THEN
    PERFORM public.assistant_lock_conversations(the_viewer, "assistant_start_conversation"."trip");
    UPDATE "public"."assistant_conversations" AS "row" SET "ended_at" = pg_catalog.clock_timestamp()
    WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = "assistant_start_conversation"."trip" AND "row"."ended_at" IS NULL;
  END IF;
  INSERT INTO "public"."assistant_conversations" ("user_id", "trip_id", "started_at")
  VALUES (the_viewer, "assistant_start_conversation"."trip", pg_catalog.clock_timestamp())
  RETURNING "id" INTO the_conversation;
  RETURN the_conversation;
END
$$;--> statement-breakpoint
-- Opens an ended conversation of the viewer again, to go on with it, and ends
-- the conversation that was open in the same trip. The summary stays until the
-- app writes a new one.
CREATE OR REPLACE FUNCTION "public"."assistant_reopen_conversation"("conversation" uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_row record;
BEGIN
  SELECT "row"."id", "row"."trip_id" INTO the_row FROM "public"."assistant_conversations" AS "row"
  WHERE "row"."id" = "assistant_reopen_conversation"."conversation" AND "row"."user_id" = the_viewer;
  IF NOT FOUND OR (the_row.trip_id IS NOT NULL AND NOT public.assistant_viewer_edits(the_row.trip_id)) THEN
    RETURN false;
  END IF;
  IF the_row.trip_id IS NOT NULL THEN
    PERFORM public.assistant_lock_conversations(the_viewer, the_row.trip_id);
  END IF;
  PERFORM 1 FROM "public"."assistant_conversations" AS "row" WHERE "row"."id" = the_row.id FOR UPDATE;
  IF the_row.trip_id IS NOT NULL THEN
    UPDATE "public"."assistant_conversations" AS "row" SET "ended_at" = pg_catalog.clock_timestamp()
    WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = the_row.trip_id AND "row"."ended_at" IS NULL AND "row"."id" <> the_row.id;
  END IF;
  UPDATE "public"."assistant_conversations" AS "row" SET "ended_at" = NULL WHERE "row"."id" = the_row.id;
  RETURN true;
END
$$;--> statement-breakpoint
-- Puts a conversation of the viewer that has no trip in a trip that the
-- viewer can change, with its changes, as the open conversation of the viewer in
-- that trip. False while another conversation of the viewer in that trip runs a
-- turn, because a user runs one turn per trip at a time.
CREATE OR REPLACE FUNCTION "public"."assistant_attach_conversation"("conversation" uuid, "trip" uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
BEGIN
  IF the_viewer IS NULL OR NOT public.assistant_viewer_edits("assistant_attach_conversation"."trip") THEN
    RETURN false;
  END IF;
  PERFORM public.assistant_lock_conversations(the_viewer, "assistant_attach_conversation"."trip");
  PERFORM 1 FROM "public"."assistant_conversations" AS "row"
  WHERE "row"."user_id" = the_viewer AND ("row"."id" = "assistant_attach_conversation"."conversation" OR "row"."trip_id" = "assistant_attach_conversation"."trip")
  ORDER BY "row"."id"
  FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM "public"."assistant_conversations" AS "row"
    WHERE "row"."id" = "assistant_attach_conversation"."conversation" AND "row"."user_id" = the_viewer AND "row"."trip_id" IS NULL
  ) OR EXISTS (
    SELECT 1 FROM "public"."assistant_conversations" AS "row"
    WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = "assistant_attach_conversation"."trip"
      AND "row"."turn_expires_at" > pg_catalog.clock_timestamp()
  ) THEN
    RETURN false;
  END IF;
  UPDATE "public"."assistant_conversations" AS "row" SET "ended_at" = pg_catalog.clock_timestamp()
  WHERE "row"."user_id" = the_viewer AND "row"."trip_id" = "assistant_attach_conversation"."trip" AND "row"."ended_at" IS NULL;
  UPDATE "public"."assistant_conversations" AS "row" SET "trip_id" = "assistant_attach_conversation"."trip", "ended_at" = NULL
  WHERE "row"."id" = "assistant_attach_conversation"."conversation";
  UPDATE "public"."assistant_changes" AS "row" SET "trip_id" = "assistant_attach_conversation"."trip"
  WHERE "row"."conversation_id" = "assistant_attach_conversation"."conversation";
  RETURN true;
END
$$;--> statement-breakpoint
-- Records what the assistant changed or offered in a segment of the viewer,
-- and gives its id. The first status of each kind: `applied` is `applied`
-- or `denied`; `proposal` and `research` are `pending`. An action of a
-- research card names the card in `parent` and the action in `action_key`;
-- the same action of the same card is recorded once, and the second call
-- gets NULL. NULL also for a conversation that is not the viewer's, and for
-- a trip that the viewer cannot change.
CREATE OR REPLACE FUNCTION "public"."assistant_record_change"("conversation" uuid, "kind" text, "status" text, "ops" jsonb, "inverse_ops" jsonb, "revision" integer, "card" jsonb, "parent" uuid, "action_key" text, "tool_call_id" text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_trip uuid;
  the_change uuid;
BEGIN
  SELECT "row"."trip_id" INTO the_trip FROM "public"."assistant_conversations" AS "row"
  WHERE "row"."id" = "assistant_record_change"."conversation" AND "row"."user_id" = the_viewer;
  IF NOT FOUND OR (the_trip IS NOT NULL AND NOT public.assistant_viewer_edits(the_trip)) THEN
    RETURN NULL;
  END IF;
  IF NOT (
    ("assistant_record_change"."kind" = 'applied' AND "assistant_record_change"."status" IN ('applied', 'denied') AND the_trip IS NOT NULL AND "assistant_record_change"."ops" IS NOT NULL)
    OR ("assistant_record_change"."kind" = 'proposal' AND "assistant_record_change"."status" = 'pending' AND the_trip IS NOT NULL AND "assistant_record_change"."ops" IS NOT NULL)
    OR ("assistant_record_change"."kind" = 'research' AND "assistant_record_change"."status" = 'pending' AND "assistant_record_change"."parent" IS NULL)
  ) THEN
    RAISE EXCEPTION 'This kind of change cannot start with this status.' USING ERRCODE = 'check_violation';
  END IF;
  IF ("assistant_record_change"."parent" IS NULL) <> ("assistant_record_change"."action_key" IS NULL) THEN
    RAISE EXCEPTION 'An action of a card needs both the card and the action.' USING ERRCODE = 'check_violation';
  END IF;
  IF "assistant_record_change"."parent" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "public"."assistant_changes" AS "research"
    WHERE "research"."id" = "assistant_record_change"."parent" AND "research"."conversation_id" = "assistant_record_change"."conversation"
      AND "research"."kind" = 'research' AND "research"."status" = 'pending'
  ) THEN
    RETURN NULL;
  END IF;
  INSERT INTO "public"."assistant_changes" ("conversation_id", "trip_id", "asker_id", "kind", "status", "ops", "inverse_ops", "revision", "card", "parent_id", "action_key", "tool_call_id")
  VALUES ("assistant_record_change"."conversation", the_trip, the_viewer, "assistant_record_change"."kind", "assistant_record_change"."status", "assistant_record_change"."ops", "assistant_record_change"."inverse_ops", "assistant_record_change"."revision", "assistant_record_change"."card", "assistant_record_change"."parent", "assistant_record_change"."action_key", "assistant_record_change"."tool_call_id")
  ON CONFLICT ("parent_id", "action_key") DO NOTHING
  RETURNING "id" INTO the_change;
  RETURN the_change;
END
$$;--> statement-breakpoint
-- Moves a change of the viewer to its next status, and gives
-- `{ status, tripId, ops, inverseOps }` for the app to apply. The row lock
-- makes a second request for the same change wait and then find the status
-- moved, so a card that is accepted twice takes effect once: the second
-- request gets NULL. The moves:
--   accept: a pending proposal becomes accepted.
--   skip:   a pending proposal or research card becomes skipped.
--   deny:   a pending proposal becomes denied, when its ops no longer apply.
--   undo:   an applied change or an accepted proposal with inverse ops becomes undone.
CREATE OR REPLACE FUNCTION "public"."assistant_decide_change"("change" uuid, "decision" text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_row record;
  next_status text;
BEGIN
  SELECT "row"."id", "row"."trip_id", "row"."kind", "row"."status", "row"."ops", "row"."inverse_ops" INTO the_row
  FROM "public"."assistant_changes" AS "row"
  WHERE "row"."id" = "assistant_decide_change"."change" AND "row"."asker_id" = the_viewer
  FOR UPDATE;
  IF NOT FOUND OR (the_row.trip_id IS NOT NULL AND NOT public.assistant_viewer_edits(the_row.trip_id)) THEN
    RETURN NULL;
  END IF;
  next_status := CASE
    WHEN "assistant_decide_change"."decision" = 'accept' AND the_row.kind = 'proposal' AND the_row.status = 'pending' THEN 'accepted'
    WHEN "assistant_decide_change"."decision" = 'skip' AND the_row.kind IN ('proposal', 'research') AND the_row.status = 'pending' THEN 'skipped'
    WHEN "assistant_decide_change"."decision" = 'deny' AND the_row.kind = 'proposal' AND the_row.status = 'pending' THEN 'denied'
    WHEN "assistant_decide_change"."decision" = 'undo' AND the_row.status IN ('applied', 'accepted') AND the_row.inverse_ops IS NOT NULL THEN 'undone'
  END;
  IF next_status IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE "public"."assistant_changes" AS "row"
  SET "status" = next_status, "decided_by" = the_viewer, "decided_at" = pg_catalog.clock_timestamp()
  WHERE "row"."id" = the_row.id;
  RETURN pg_catalog.jsonb_build_object('status', next_status, 'tripId', the_row.trip_id, 'ops', the_row.ops, 'inverseOps', the_row.inverse_ops);
END
$$;--> statement-breakpoint
DROP FUNCTION "public"."assistant_lock_segments"(uuid, uuid);
