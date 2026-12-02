CREATE TABLE "timeline_events" (
	"meeting_id" uuid NOT NULL,
	"run" timestamp with time zone NOT NULL,
	"line" integer NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"seat" text,
	"event" text NOT NULL,
	"fields" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timeline_events_meeting_id_run_line_pk" PRIMARY KEY("meeting_id","run","line")
);
--> statement-breakpoint
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE no action ON UPDATE no action;