CREATE TABLE "transcript_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"meeting_id" uuid NOT NULL,
	"seat" text NOT NULL,
	"agent_session_id" text NOT NULL,
	"from_line" integer NOT NULL,
	"to_line" integer NOT NULL,
	"pathname" text NOT NULL,
	"bytes" integer NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_chunks_start_key" UNIQUE("meeting_id","agent_session_id","from_line")
);
--> statement-breakpoint
ALTER TABLE "transcript_chunks" ADD CONSTRAINT "transcript_chunks_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transcript_chunks_seat_idx" ON "transcript_chunks" USING btree ("meeting_id","seat");