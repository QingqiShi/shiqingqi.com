CREATE TABLE "team_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_session_id" uuid NOT NULL,
	"date" date NOT NULL,
	"process_index" integer NOT NULL,
	"agent_id" text NOT NULL,
	"amount_usd" double precision NOT NULL,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_expenses_dedupe_key_unique" UNIQUE("dedupe_key"),
	CONSTRAINT "team_expenses_amount_usd_check" CHECK ("team_expenses"."amount_usd" > 0)
);
--> statement-breakpoint
ALTER TABLE "team_expenses" ADD CONSTRAINT "team_expenses_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_expenses_team_session_id_idx" ON "team_expenses" USING btree ("team_session_id");