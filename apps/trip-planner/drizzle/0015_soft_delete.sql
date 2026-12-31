ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_conversation_id_assistant_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_asker_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_parent_id_assistant_changes_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_decided_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_changes" DROP CONSTRAINT "assistant_changes_member_fk";
--> statement-breakpoint
ALTER TABLE "assistant_conversations" DROP CONSTRAINT "assistant_conversations_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_conversations" DROP CONSTRAINT "assistant_conversations_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_conversations" DROP CONSTRAINT "assistant_conversations_member_fk";
--> statement-breakpoint
ALTER TABLE "assistant_files" DROP CONSTRAINT "assistant_files_conversation_id_assistant_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_memories" DROP CONSTRAINT "assistant_memories_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_memories" DROP CONSTRAINT "assistant_memories_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_memories" DROP CONSTRAINT "assistant_memories_updated_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_messages" DROP CONSTRAINT "assistant_messages_conversation_id_assistant_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_members" DROP CONSTRAINT "trip_members_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_members" DROP CONSTRAINT "trip_members_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_places" DROP CONSTRAINT "trip_places_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_revisions" DROP CONSTRAINT "trip_revisions_trip_id_trips_id_fk";
--> statement-breakpoint
ALTER TABLE "trip_revisions" DROP CONSTRAINT "trip_revisions_author_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "assistant_memories_trip_path_key";--> statement-breakpoint
DROP INDEX "assistant_memories_user_path_key";--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trip_members" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_conversation_id_assistant_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."assistant_conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_asker_id_users_id_fk" FOREIGN KEY ("asker_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_parent_id_assistant_changes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."assistant_changes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_member_fk" FOREIGN KEY ("trip_id","asker_id") REFERENCES "public"."trip_members"("trip_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_member_fk" FOREIGN KEY ("trip_id","user_id") REFERENCES "public"."trip_members"("trip_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_files" ADD CONSTRAINT "assistant_files_conversation_id_assistant_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."assistant_conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "assistant_memories_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "assistant_memories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_memories" ADD CONSTRAINT "assistant_memories_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_conversation_id_assistant_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."assistant_conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_places" ADD CONSTRAINT "trip_places_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_revisions" ADD CONSTRAINT "trip_revisions_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_revisions" ADD CONSTRAINT "trip_revisions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_memories_trip_path_key" ON "assistant_memories" USING btree ("trip_id","path") WHERE "assistant_memories"."trip_id" is not null and "assistant_memories"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_memories_user_path_key" ON "assistant_memories" USING btree ("user_id","path") WHERE "assistant_memories"."user_id" is not null and "assistant_memories"."deleted_at" is null;--> statement-breakpoint
-- Nothing that a user made is erased. A deleted account, trip or memory file and
-- a removed member keep their rows with a time, and every way to read them checks
-- that time. The foreign keys above no longer cascade, so that a DELETE of a row
-- that holds content fails.
-- 
-- True while a trip is open: no owner deleted it, and one of its owners has an
-- account that is not deleted. An account that is deleted closes the trips that
-- only it owns, and its recovery opens them, with no write to the trips.
CREATE FUNCTION "public"."trips_is_open"("trip" uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (
  SELECT 1 FROM "public"."trips" AS "row"
  INNER JOIN "public"."trip_members" AS "owner" ON "owner"."trip_id" = "row"."id" AND "owner"."role" = 'owner' AND "owner"."removed_at" IS NULL
  INNER JOIN "public"."users" AS "person" ON "person"."id" = "owner"."user_id" AND "person"."deleted_at" IS NULL
  WHERE "row"."id" = "trips_is_open"."trip" AND "row"."deleted_at" IS NULL
) $$;--> statement-breakpoint
-- The role of the viewer in an open trip. NULL when the viewer is not a member
-- of it, was removed, or has a deleted account. Every check of a member below
-- goes through it. The account is checked here as well as at the start of the
-- transaction, so that a deletion also stops the work that is under way.
CREATE FUNCTION "public"."trips_viewer_role"("trip" uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT "member"."role" FROM "public"."trip_members" AS "member" WHERE "member"."trip_id" = "trips_viewer_role"."trip" AND "member"."user_id" = public.trips_viewer_id() AND "member"."removed_at" IS NULL AND EXISTS (SELECT 1 FROM "public"."users" AS "person" WHERE "person"."id" = "member"."user_id" AND "person"."deleted_at" IS NULL) AND public.trips_is_open("trips_viewer_role"."trip") $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."trips_is_open"(uuid), "public"."trips_viewer_role"(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."trips_is_open"(uuid), "public"."trips_viewer_role"(uuid) TO "trips_app";--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."trips_viewer_owns"("trip" uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT COALESCE(public.trips_viewer_role("trips_viewer_owns"."trip") = 'owner', false) $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_viewer_edits"("trip" uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT COALESCE(public.trips_viewer_role("assistant_viewer_edits"."trip") IN ('owner', 'editor'), false) $$;--> statement-breakpoint
-- The policies of trips, revisions, places and trip memories look for a row of
-- the viewer in `trip_members`, and this policy applies to that search too. So it
-- closes all of them.
ALTER POLICY "own_membership" ON "trip_members" USING ("user_id" = public.trips_viewer_id() AND "removed_at" IS NULL AND public.trips_is_open("trip_id"));--> statement-breakpoint
-- The policies of messages and files follow this one in the same way.
ALTER POLICY "own_conversation" ON "assistant_conversations" USING ("user_id" = public.trips_viewer_id() AND ("trip_id" IS NULL OR public.trips_viewer_role("trip_id") IS NOT NULL));--> statement-breakpoint
ALTER POLICY "own_change" ON "assistant_changes" USING ("asker_id" = public.trips_viewer_id() AND ("trip_id" IS NULL OR public.trips_viewer_role("trip_id") IS NOT NULL));--> statement-breakpoint
ALTER POLICY "own_or_member_memory" ON "assistant_memories" USING ("deleted_at" IS NULL AND ("user_id" = public.trips_viewer_id() OR EXISTS (SELECT 1 FROM "trip_members" WHERE "trip_members"."trip_id" = "assistant_memories"."trip_id" AND "trip_members"."user_id" = public.trips_viewer_id())));--> statement-breakpoint
-- Marks the account of `person` as deleted, which closes the trips that no other
-- user owns. The invites that the user made end for good, because they give
-- access. The account deletion runs it as the owner of the tables.
CREATE OR REPLACE FUNCTION "public"."trips_forget_user"("person" uuid) RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  UPDATE "public"."users" AS "row" SET "deleted_at" = pg_catalog.now() WHERE "row"."id" = "trips_forget_user"."person" AND "row"."deleted_at" IS NULL;
  DELETE FROM "public"."trip_invites" AS "invite" WHERE "invite"."created_by" = "trips_forget_user"."person";
END
$$;--> statement-breakpoint
-- The open trips that `person` owns and no other user with an account owns.
CREATE OR REPLACE FUNCTION "public"."trips_owned_only_by"("person" uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT "mine"."trip_id" FROM "public"."trip_members" AS "mine" WHERE "mine"."user_id" = "trips_owned_only_by"."person" AND "mine"."role" = 'owner' AND public.trips_is_open("mine"."trip_id") AND NOT EXISTS (SELECT 1 FROM "public"."trip_members" AS "other" INNER JOIN "public"."users" AS "account" ON "account"."id" = "other"."user_id" AND "account"."deleted_at" IS NULL WHERE "other"."trip_id" = "mine"."trip_id" AND "other"."role" = 'owner' AND "other"."user_id" <> "trips_owned_only_by"."person") $$;--> statement-breakpoint
-- Closes a trip that the viewer owns, for all its members, and ends its invites.
-- False for any other trip.
CREATE OR REPLACE FUNCTION "public"."trips_delete"("trip" uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ WITH "gone" AS (UPDATE "public"."trips" AS "row" SET "deleted_at" = pg_catalog.now() WHERE "row"."id" = "trips_delete"."trip" AND "row"."deleted_at" IS NULL AND public.trips_viewer_owns("trips_delete"."trip") RETURNING "row"."id"), "ended" AS (DELETE FROM "public"."trip_invites" AS "invite" WHERE "invite"."trip_id" IN (SELECT "gone"."id" FROM "gone")) SELECT EXISTS (SELECT 1 FROM "gone") $$;--> statement-breakpoint
-- Opens a deleted trip of the viewer again, for all its members. False for any
-- other trip.
CREATE FUNCTION "public"."trips_undelete"("trip" uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ WITH "back" AS (UPDATE "public"."trips" AS "row" SET "deleted_at" = NULL WHERE "row"."id" = "trips_undelete"."trip" AND "row"."deleted_at" IS NOT NULL AND EXISTS (SELECT 1 FROM "public"."trip_members" AS "member" WHERE "member"."trip_id" = "trips_undelete"."trip" AND "member"."user_id" = public.trips_viewer_id() AND "member"."role" = 'owner') RETURNING 1) SELECT EXISTS (SELECT 1 FROM "back") $$;--> statement-breakpoint
-- The deleted trips that the viewer owns, with their newest document.
CREATE FUNCTION "public"."trips_viewer_deleted"() RETURNS TABLE ("trip_id" uuid, "document" jsonb, "deleted_at" timestamp with time zone)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT DISTINCT ON ("row"."id") "row"."id", "revision"."document", "row"."deleted_at" FROM "public"."trips" AS "row" INNER JOIN "public"."trip_members" AS "member" ON "member"."trip_id" = "row"."id" AND "member"."user_id" = public.trips_viewer_id() AND "member"."role" = 'owner' INNER JOIN "public"."trip_revisions" AS "revision" ON "revision"."trip_id" = "row"."id" WHERE "row"."deleted_at" IS NOT NULL ORDER BY "row"."id", "revision"."revision" DESC $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."trips_undelete"(uuid), "public"."trips_viewer_deleted"() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."trips_undelete"(uuid), "public"."trips_viewer_deleted"() TO "trips_app";--> statement-breakpoint
-- A removed member who joins again gets the old row back, and with it the old
-- conversations.
CREATE OR REPLACE FUNCTION "public"."trips_join_by_invite"(hash text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_invite record;
BEGIN
  IF the_viewer IS NULL THEN
    RETURN NULL;
  END IF;
  -- The lock makes a second request with the same invite wait, and then
  -- find no row.
  SELECT "invite"."id", "invite"."trip_id" INTO the_invite
  FROM "public"."trip_invites" AS "invite"
  WHERE "invite"."token_hash" = "trips_join_by_invite"."hash" AND "invite"."expires_at" > pg_catalog.now() AND public.trips_is_open("invite"."trip_id")
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  INSERT INTO "public"."trip_members" AS "member" ("trip_id", "user_id", "role")
  VALUES (the_invite.trip_id, the_viewer, 'editor')
  ON CONFLICT ("trip_id", "user_id") DO UPDATE SET "removed_at" = NULL, "role" = EXCLUDED."role", "created_at" = EXCLUDED."created_at"
  WHERE "member"."removed_at" IS NOT NULL;
  IF FOUND THEN
    DELETE FROM "public"."trip_invites" AS "invite" WHERE "invite"."id" = the_invite.id;
  END IF;
  RETURN the_invite.trip_id;
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."trips_invite_is_open"(hash text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM "public"."trip_invites" AS "invite" WHERE "invite"."token_hash" = "trips_invite_is_open"."hash" AND "invite"."expires_at" > pg_catalog.now() AND public.trips_is_open("invite"."trip_id")) $$;--> statement-breakpoint
-- A member with a deleted account is in the list too, because the recovery of
-- the account gives the access back. An owner can remove the member before that.
DROP FUNCTION "public"."trips_members_of"(uuid);--> statement-breakpoint
CREATE FUNCTION "public"."trips_members_of"(trip uuid)
RETURNS TABLE(user_id uuid, email text, role text, joined_at timestamp with time zone, account_deleted boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT "member"."user_id", "person"."email", "member"."role", "member"."created_at", "person"."deleted_at" IS NOT NULL FROM "public"."trip_members" AS "member" INNER JOIN "public"."users" AS "person" ON "person"."id" = "member"."user_id" WHERE "member"."trip_id" = "trips_members_of"."trip" AND "member"."removed_at" IS NULL AND public.trips_viewer_owns("trips_members_of"."trip") $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."trips_members_of"(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."trips_members_of"(uuid) TO "trips_app";--> statement-breakpoint
-- An owner stays: a trip must keep one.
CREATE OR REPLACE FUNCTION "public"."trips_remove_member"(trip uuid, member uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ WITH "gone" AS (UPDATE "public"."trip_members" AS "row" SET "removed_at" = pg_catalog.now() WHERE "row"."trip_id" = "trips_remove_member"."trip" AND "row"."user_id" = "trips_remove_member"."member" AND "row"."role" <> 'owner' AND "row"."removed_at" IS NULL AND public.trips_viewer_owns("trips_remove_member"."trip") RETURNING 1) SELECT EXISTS (SELECT 1 FROM "gone") $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."trips_log_ai_run"(trip uuid, kind text, model text, status text, rounds integer, input_tokens integer, output_tokens integer, cache_read_tokens integer, cache_write_tokens integer, duration_ms integer, web_searches integer, web_fetches integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ INSERT INTO "public"."ai_runs" ("user_id", "trip_id", "kind", "model", "status", "rounds", "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens", "duration_ms", "web_searches", "web_fetches")
SELECT public.trips_viewer_id(), CASE WHEN public.trips_viewer_role("trips_log_ai_run"."trip") IS NOT NULL THEN "trips_log_ai_run"."trip" END, "trips_log_ai_run"."kind", "trips_log_ai_run"."model", "trips_log_ai_run"."status", "trips_log_ai_run"."rounds", "trips_log_ai_run"."input_tokens", "trips_log_ai_run"."output_tokens", "trips_log_ai_run"."cache_read_tokens", "trips_log_ai_run"."cache_write_tokens", "trips_log_ai_run"."duration_ms", "trips_log_ai_run"."web_searches", "trips_log_ai_run"."web_fetches"
WHERE public.trips_viewer_id() IS NOT NULL $$;--> statement-breakpoint
-- `trips_save` and `trips_restore` keep every revision. They used to delete the
-- revisions before the newest 100. The lock comes before the check of the viewer,
-- so that a save that waits for a deletion of the trip finds it deleted.
-- A save goes into the newest revision only when it takes nothing out of it: each
-- `id` in the old document is still in the new one. Otherwise the thing that the
-- author added and removed within the 10 minutes would be in no revision.
CREATE OR REPLACE FUNCTION "public"."trips_save"(trip uuid, read_revision integer, read_updated_at timestamp with time zone, document jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  newest record;
BEGIN
  PERFORM 1 FROM "public"."trips" AS "row" WHERE "row"."id" = "trips_save"."trip" FOR UPDATE;
  IF NOT public.assistant_viewer_edits("trips_save"."trip") THEN
    RETURN NULL;
  END IF;
  SELECT "revision"."id", "revision"."revision", "revision"."author_id", "revision"."created_at", "revision"."updated_at", "revision"."document" INTO newest
  FROM "public"."trip_revisions" AS "revision"
  WHERE "revision"."trip_id" = "trips_save"."trip"
  ORDER BY "revision"."revision" DESC
  LIMIT 1;
  IF newest.revision IS DISTINCT FROM "trips_save"."read_revision" OR newest.updated_at IS DISTINCT FROM "trips_save"."read_updated_at" THEN
    RAISE EXCEPTION 'The trip changed after it was read.' USING ERRCODE = 'serialization_failure';
  END IF;
  IF newest.author_id = the_viewer AND newest.created_at > pg_catalog.clock_timestamp() - interval '10 minutes' AND NOT EXISTS (
    SELECT pg_catalog.jsonb_path_query(newest.document, '$.**.id') EXCEPT SELECT pg_catalog.jsonb_path_query("trips_save"."document", '$.**.id')
  ) THEN
    UPDATE "public"."trip_revisions" AS "revision"
    SET "document" = "trips_save"."document", "updated_at" = pg_catalog.clock_timestamp()
    WHERE "revision"."id" = newest.id;
    RETURN newest.revision;
  END IF;
  INSERT INTO "public"."trip_revisions" ("trip_id", "revision", "document", "author_id", "created_at", "updated_at")
  VALUES ("trips_save"."trip", newest.revision + 1, "trips_save"."document", the_viewer, pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp());
  RETURN newest.revision + 1;
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."trips_restore"(trip uuid, read_revision integer, read_updated_at timestamp with time zone, from_revision integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  newest record;
  the_document jsonb;
BEGIN
  PERFORM 1 FROM "public"."trips" AS "row" WHERE "row"."id" = "trips_restore"."trip" FOR UPDATE;
  IF NOT public.assistant_viewer_edits("trips_restore"."trip") THEN
    RETURN NULL;
  END IF;
  SELECT "revision"."revision", "revision"."updated_at" INTO newest
  FROM "public"."trip_revisions" AS "revision"
  WHERE "revision"."trip_id" = "trips_restore"."trip"
  ORDER BY "revision"."revision" DESC
  LIMIT 1;
  SELECT "revision"."document" INTO the_document
  FROM "public"."trip_revisions" AS "revision"
  WHERE "revision"."trip_id" = "trips_restore"."trip" AND "revision"."revision" = "trips_restore"."from_revision";
  IF newest.revision IS DISTINCT FROM "trips_restore"."read_revision" OR newest.updated_at IS DISTINCT FROM "trips_restore"."read_updated_at" OR the_document IS NULL THEN
    RAISE EXCEPTION 'The trip changed after it was read.' USING ERRCODE = 'serialization_failure';
  END IF;
  INSERT INTO "public"."trip_revisions" ("trip_id", "revision", "document", "author_id", "created_at", "updated_at")
  VALUES ("trips_restore"."trip", newest.revision + 1, the_document, the_viewer, pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp());
  RETURN newest.revision + 1;
END
$$;--> statement-breakpoint
-- A conversation of a trip that the viewer can no longer open takes no more
-- writes. A turn that is under way can still release its lock.
CREATE OR REPLACE FUNCTION "public"."assistant_end_conversation"(conversation uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ WITH "ended" AS (UPDATE "public"."assistant_conversations" AS "row" SET "ended_at" = pg_catalog.clock_timestamp() WHERE "row"."id" = "assistant_end_conversation"."conversation" AND "row"."user_id" = public.trips_viewer_id() AND "row"."ended_at" IS NULL AND ("row"."trip_id" IS NULL OR public.assistant_viewer_edits("row"."trip_id")) RETURNING 1) SELECT EXISTS (SELECT 1 FROM "ended") $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_save_summary"(conversation uuid, summary text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ WITH "saved" AS (UPDATE "public"."assistant_conversations" AS "row" SET "summary" = "assistant_save_summary"."summary", "summary_at" = pg_catalog.clock_timestamp() WHERE "row"."id" = "assistant_save_summary"."conversation" AND "row"."user_id" = public.trips_viewer_id() AND ("row"."trip_id" IS NULL OR public.assistant_viewer_edits("row"."trip_id")) RETURNING 1) SELECT EXISTS (SELECT 1 FROM "saved") $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_stop_turn"(conversation uuid, turn uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ WITH "stopped" AS (UPDATE "public"."assistant_conversations" AS "row" SET "stopped_turn_id" = "row"."turn_id", "turn_expires_at" = LEAST("row"."turn_expires_at", pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => 15)) WHERE "row"."id" = "assistant_stop_turn"."conversation" AND "row"."user_id" = public.trips_viewer_id() AND "row"."turn_expires_at" > pg_catalog.clock_timestamp() AND "row"."turn_id" = "assistant_stop_turn"."turn" AND ("row"."trip_id" IS NULL OR public.assistant_viewer_edits("row"."trip_id")) RETURNING 1) SELECT EXISTS (SELECT 1 FROM "stopped") $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_set_change_result"(change uuid, revision integer, inverse_ops jsonb)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$ WITH "set" AS (UPDATE "public"."assistant_changes" AS "row" SET "revision" = "assistant_set_change_result"."revision", "inverse_ops" = "assistant_set_change_result"."inverse_ops" WHERE "row"."id" = "assistant_set_change_result"."change" AND "row"."asker_id" = public.trips_viewer_id() AND "row"."status" IN ('applied', 'accepted') AND "row"."revision" IS NULL AND ("row"."trip_id" IS NULL OR public.assistant_viewer_edits("row"."trip_id")) RETURNING 1) SELECT EXISTS (SELECT 1 FROM "set") $$;--> statement-breakpoint
-- The memory functions work on the files in use. A deleted file does not count
-- toward the 100 files of a scope and does not take its path.
CREATE OR REPLACE FUNCTION "public"."assistant_write_memory"(trip uuid, path text, content text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_count integer;
BEGIN
  IF the_viewer IS NULL OR ("assistant_write_memory"."trip" IS NOT NULL AND NOT public.assistant_viewer_edits("assistant_write_memory"."trip")) THEN
    RETURN 'forbidden';
  END IF;
  IF NOT public.assistant_memory_path_ok("assistant_write_memory"."path") OR "assistant_write_memory"."content" IS NULL OR pg_catalog.octet_length("assistant_write_memory"."content") > 16384 THEN
    RETURN 'invalid';
  END IF;
  IF "assistant_write_memory"."trip" IS NOT NULL THEN
    SELECT pg_catalog.count(*) INTO the_count FROM "public"."assistant_memories" AS "row"
    WHERE "row"."trip_id" = "assistant_write_memory"."trip" AND "row"."deleted_at" IS NULL AND "row"."path" <> "assistant_write_memory"."path";
    IF the_count >= 100 THEN
      RETURN 'full';
    END IF;
    INSERT INTO "public"."assistant_memories" ("trip_id", "path", "content", "updated_by")
    VALUES ("assistant_write_memory"."trip", "assistant_write_memory"."path", "assistant_write_memory"."content", the_viewer)
    ON CONFLICT ("trip_id", "path") WHERE "trip_id" IS NOT NULL AND "deleted_at" IS NULL
    DO UPDATE SET "content" = EXCLUDED."content", "updated_by" = EXCLUDED."updated_by", "updated_at" = pg_catalog.clock_timestamp();
  ELSE
    SELECT pg_catalog.count(*) INTO the_count FROM "public"."assistant_memories" AS "row"
    WHERE "row"."user_id" = the_viewer AND "row"."deleted_at" IS NULL AND "row"."path" <> "assistant_write_memory"."path";
    IF the_count >= 100 THEN
      RETURN 'full';
    END IF;
    INSERT INTO "public"."assistant_memories" ("user_id", "path", "content", "updated_by")
    VALUES (the_viewer, "assistant_write_memory"."path", "assistant_write_memory"."content", the_viewer)
    ON CONFLICT ("user_id", "path") WHERE "user_id" IS NOT NULL AND "deleted_at" IS NULL
    DO UPDATE SET "content" = EXCLUDED."content", "updated_by" = EXCLUDED."updated_by", "updated_at" = pg_catalog.clock_timestamp();
  END IF;
  RETURN 'written';
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_rename_memory"(trip uuid, from_path text, to_path text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  old_path text := "assistant_rename_memory"."from_path";
  new_path text := "assistant_rename_memory"."to_path";
BEGIN
  IF the_viewer IS NULL OR ("assistant_rename_memory"."trip" IS NOT NULL AND NOT public.assistant_viewer_edits("assistant_rename_memory"."trip")) THEN
    RETURN 'forbidden';
  END IF;
  IF NOT public.assistant_memory_path_ok(old_path) OR NOT public.assistant_memory_path_ok(new_path)
    OR new_path = old_path OR pg_catalog.starts_with(new_path, old_path || '/') THEN
    RETURN 'invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "public"."assistant_memories" AS "row"
    WHERE (CASE WHEN "assistant_rename_memory"."trip" IS NULL THEN "row"."user_id" = the_viewer ELSE "row"."trip_id" = "assistant_rename_memory"."trip" END)
      AND "row"."deleted_at" IS NULL
      AND ("row"."path" = old_path OR pg_catalog.starts_with("row"."path", old_path || '/'))
  ) THEN
    RETURN 'missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "public"."assistant_memories" AS "row"
    WHERE (CASE WHEN "assistant_rename_memory"."trip" IS NULL THEN "row"."user_id" = the_viewer ELSE "row"."trip_id" = "assistant_rename_memory"."trip" END)
      AND "row"."deleted_at" IS NULL
      AND ("row"."path" = new_path OR pg_catalog.starts_with("row"."path", new_path || '/') OR pg_catalog.starts_with(new_path, "row"."path" || '/'))
  ) THEN
    RETURN 'exists';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "public"."assistant_memories" AS "row"
    WHERE (CASE WHEN "assistant_rename_memory"."trip" IS NULL THEN "row"."user_id" = the_viewer ELSE "row"."trip_id" = "assistant_rename_memory"."trip" END)
      AND "row"."deleted_at" IS NULL
      AND pg_catalog.starts_with("row"."path", old_path || '/')
      AND pg_catalog.char_length(new_path) + pg_catalog.char_length("row"."path") - pg_catalog.char_length(old_path) > 200
  ) THEN
    RETURN 'invalid';
  END IF;
  UPDATE "public"."assistant_memories" AS "row"
  SET "path" = new_path || pg_catalog.substr("row"."path", pg_catalog.char_length(old_path) + 1), "updated_by" = the_viewer, "updated_at" = pg_catalog.clock_timestamp()
  WHERE (CASE WHEN "assistant_rename_memory"."trip" IS NULL THEN "row"."user_id" = the_viewer ELSE "row"."trip_id" = "assistant_rename_memory"."trip" END)
      AND "row"."deleted_at" IS NULL
    AND ("row"."path" = old_path OR pg_catalog.starts_with("row"."path", old_path || '/'));
  RETURN 'renamed';
END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."assistant_delete_memory"(trip uuid, path text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  the_viewer uuid := public.trips_viewer_id();
  the_count integer;
BEGIN
  IF the_viewer IS NULL OR ("assistant_delete_memory"."trip" IS NOT NULL AND NOT public.assistant_viewer_edits("assistant_delete_memory"."trip")) THEN
    RETURN NULL;
  END IF;
  UPDATE "public"."assistant_memories" AS "row" SET "deleted_at" = pg_catalog.now()
  WHERE (CASE WHEN "assistant_delete_memory"."trip" IS NULL THEN "row"."user_id" = the_viewer ELSE "row"."trip_id" = "assistant_delete_memory"."trip" END)
    AND "row"."deleted_at" IS NULL
    AND ("row"."path" = "assistant_delete_memory"."path" OR pg_catalog.starts_with("row"."path", "assistant_delete_memory"."path" || '/'));
  GET DIAGNOSTICS the_count = ROW_COUNT;
  RETURN the_count;
END
$$;--> statement-breakpoint
-- The deleted files of a trip that the viewer can change, or of the viewer's own
-- memory for NULL, newest deletion first.
CREATE FUNCTION "public"."assistant_deleted_memories"("trip" uuid) RETURNS TABLE ("id" uuid, "path" text, "content" text, "deleted_at" timestamp with time zone)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT "row"."id", "row"."path", "row"."content", "row"."deleted_at" FROM "public"."assistant_memories" AS "row" WHERE "row"."deleted_at" IS NOT NULL AND (CASE WHEN "assistant_deleted_memories"."trip" IS NULL THEN "row"."user_id" = public.trips_viewer_id() ELSE "row"."trip_id" = "assistant_deleted_memories"."trip" AND public.assistant_viewer_edits("assistant_deleted_memories"."trip") END) ORDER BY "row"."deleted_at" DESC, "row"."id" $$;--> statement-breakpoint
-- Puts a deleted file back at its path. Gives `restored`, or `missing` for a file
-- that is not deleted or that the viewer cannot change, `exists` when another file
-- has its path now, or `full`.
CREATE FUNCTION "public"."assistant_restore_memory"("memory" uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  the_row record;
BEGIN
  SELECT "row"."id", "row"."trip_id", "row"."user_id", "row"."path" INTO the_row
  FROM "public"."assistant_memories" AS "row"
  WHERE "row"."id" = "assistant_restore_memory"."memory" AND "row"."deleted_at" IS NOT NULL
    AND ("row"."user_id" = public.trips_viewer_id() OR public.assistant_viewer_edits("row"."trip_id"))
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;
  IF (
    SELECT pg_catalog.count(*) FROM "public"."assistant_memories" AS "row"
    WHERE ("row"."trip_id" = the_row.trip_id OR "row"."user_id" = the_row.user_id) AND "row"."deleted_at" IS NULL
  ) >= 100 THEN
    RETURN 'full';
  END IF;
  UPDATE "public"."assistant_memories" AS "row" SET "deleted_at" = NULL WHERE "row"."id" = the_row.id;
  RETURN 'restored';
EXCEPTION WHEN unique_violation THEN
  RETURN 'exists';
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."assistant_deleted_memories"(uuid), "public"."assistant_restore_memory"(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."assistant_deleted_memories"(uuid), "public"."assistant_restore_memory"(uuid) TO "trips_app";
