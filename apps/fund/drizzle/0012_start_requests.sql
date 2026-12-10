CREATE TABLE "start_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "start_requests_requested_at_idx" ON "start_requests" USING btree ("requested_at");--> statement-breakpoint
CREATE INDEX "message_log_entries_kind_created_at_idx" ON "message_log_entries" USING btree ("kind","created_at");