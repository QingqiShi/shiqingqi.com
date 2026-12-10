ALTER TABLE "meetings" RENAME TO "team_sessions";--> statement-breakpoint
ALTER INDEX "meetings_pkey" RENAME TO "team_sessions_pkey";--> statement-breakpoint
ALTER INDEX "meetings_opened_at_idx" RENAME TO "team_sessions_opened_at_idx";--> statement-breakpoint
ALTER TABLE "seats" RENAME TO "agents";--> statement-breakpoint
ALTER INDEX "seats_pkey" RENAME TO "agents_pkey";--> statement-breakpoint
ALTER TABLE "record_entries" RENAME TO "message_log_entries";--> statement-breakpoint
ALTER INDEX "record_entries_pkey" RENAME TO "message_log_entries_pkey";--> statement-breakpoint
ALTER TABLE "message_log_entries" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER TABLE "message_log_entries" RENAME COLUMN "seat" TO "agent";--> statement-breakpoint
ALTER TABLE "message_log_entries" RENAME COLUMN "to_seats" TO "to_agents";--> statement-breakpoint
ALTER TABLE "message_log_entries" RENAME CONSTRAINT "record_entries_meeting_position_key" TO "message_log_entries_team_session_position_key";--> statement-breakpoint
ALTER TABLE "message_log_entries" RENAME CONSTRAINT "record_entries_meeting_id_meetings_id_fk" TO "message_log_entries_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "timeline_events" RENAME TO "runner_events";--> statement-breakpoint
ALTER TABLE "runner_events" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER TABLE "runner_events" RENAME COLUMN "run" TO "process_started_at";--> statement-breakpoint
ALTER TABLE "runner_events" RENAME COLUMN "seat" TO "agent";--> statement-breakpoint
ALTER TABLE "runner_events" RENAME CONSTRAINT "timeline_events_meeting_id_run_line_pk" TO "runner_events_team_session_id_process_started_at_line_pk";--> statement-breakpoint
ALTER TABLE "runner_events" RENAME CONSTRAINT "timeline_events_meeting_id_meetings_id_fk" TO "runner_events_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "transcript_chunks" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER TABLE "transcript_chunks" RENAME COLUMN "seat" TO "agent";--> statement-breakpoint
ALTER INDEX "transcript_chunks_seat_idx" RENAME TO "transcript_chunks_agent_idx";--> statement-breakpoint
ALTER TABLE "transcript_chunks" RENAME CONSTRAINT "transcript_chunks_meeting_id_meetings_id_fk" TO "transcript_chunks_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "file_versions" RENAME COLUMN "told_in_meeting_id" TO "told_in_team_session_id";--> statement-breakpoint
ALTER TABLE "file_versions" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER TABLE "file_versions" RENAME CONSTRAINT "file_versions_told_in_meeting_id_meetings_id_fk" TO "file_versions_told_in_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "file_versions" RENAME CONSTRAINT "file_versions_meeting_id_meetings_id_fk" TO "file_versions_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "reminders" RENAME COLUMN "seat" TO "agent";--> statement-breakpoint
ALTER TABLE "reminders" RENAME COLUMN "created_in_meeting_id" TO "created_in_team_session_id";--> statement-breakpoint
ALTER TABLE "reminders" RENAME CONSTRAINT "reminders_created_in_meeting_id_meetings_id_fk" TO "reminders_created_in_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "orders" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER TABLE "orders" RENAME COLUMN "cancel_in_meeting_id" TO "cancel_in_team_session_id";--> statement-breakpoint
ALTER INDEX "orders_meeting_id_idx" RENAME TO "orders_team_session_id_idx";--> statement-breakpoint
ALTER TABLE "orders" RENAME CONSTRAINT "orders_meeting_id_meetings_id_fk" TO "orders_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "orders" RENAME CONSTRAINT "orders_cancel_in_meeting_id_meetings_id_fk" TO "orders_cancel_in_team_session_id_team_sessions_id_fk";--> statement-breakpoint
ALTER TABLE "trade_log_entries" RENAME COLUMN "meeting_id" TO "team_session_id";--> statement-breakpoint
ALTER INDEX "trade_log_entries_meeting_id_idx" RENAME TO "trade_log_entries_team_session_id_idx";--> statement-breakpoint
ALTER TABLE "trade_log_entries" RENAME CONSTRAINT "trade_log_entries_meeting_id_meetings_id_fk" TO "trade_log_entries_team_session_id_team_sessions_id_fk";--> statement-breakpoint
UPDATE "message_log_entries" SET "agent" = 'server' WHERE "agent" = 'platform';--> statement-breakpoint
UPDATE "message_log_entries" SET "kind" = 'private_message', "body" = CASE WHEN "body" = '(no message)' THEN '(no private message)' ELSE "body" END WHERE "kind" = 'message';--> statement-breakpoint
UPDATE "runner_events" SET "event" = CASE "event"
  WHEN 'shown' THEN 'delivered'
  WHEN 'floor' THEN 'called_on'
  WHEN 'floor_unused' THEN 'called_on_unused'
  WHEN 'seat_down' THEN 'agent_unavailable'
END WHERE "event" IN ('shown', 'floor', 'floor_unused', 'seat_down');--> statement-breakpoint
UPDATE "runner_events" SET "fields" = ("fields" - 'meeting') || jsonb_build_object('teamSession', "fields" -> 'meeting') WHERE "fields" ? 'meeting';--> statement-breakpoint
UPDATE "runner_events" SET "fields" = ("fields" - 'seat') || jsonb_build_object('agent', "fields" -> 'seat') WHERE "fields" ? 'seat';--> statement-breakpoint
UPDATE "runner_events" SET "fields" = ("fields" - 'shown') || jsonb_build_object('delivered', "fields" -> 'shown') WHERE "event" = 'called_on' AND "fields" ? 'shown';--> statement-breakpoint
UPDATE "runner_events" SET "fields" = jsonb_set("fields", '{kind}', '"private_message"') WHERE "event" = 'entry' AND "fields" ->> 'kind' = 'message';--> statement-breakpoint
UPDATE "runner_events" SET "fields" = jsonb_set("fields", '{name}', '"send_private_message"') WHERE "event" = 'tool' AND "fields" ->> 'name' = 'send_message';--> statement-breakpoint
UPDATE "team_sessions" SET "usage" = ("usage" - 'seatsUsed') || jsonb_build_object('agentsUsed', "usage" -> 'seatsUsed') WHERE jsonb_typeof("usage") = 'object' AND "usage" ? 'seatsUsed';--> statement-breakpoint
UPDATE "runner_requests" SET "tool" = CASE "tool"
  WHEN 'open_meeting' THEN 'open_team_session'
  WHEN 'interrupt_meeting' THEN 'interrupt_team_session'
  WHEN 'close_meeting' THEN 'close_team_session'
  WHEN 'list_meetings' THEN 'list_team_sessions'
  WHEN 'add_to_record' THEN 'add_to_message_log'
  WHEN 'read_record' THEN 'read_message_log'
  WHEN 'report_timeline' THEN 'report_events'
END WHERE "tool" IN ('open_meeting', 'interrupt_meeting', 'close_meeting', 'list_meetings', 'add_to_record', 'read_record', 'report_timeline');
