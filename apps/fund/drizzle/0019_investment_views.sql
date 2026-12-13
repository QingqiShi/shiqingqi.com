CREATE TABLE "investment_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"version" integer NOT NULL,
	"status" text NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"team_session_id" uuid,
	"written_by" text NOT NULL,
	"claim" text NOT NULL,
	"market_believes" text NOT NULL,
	"chain" jsonb NOT NULL,
	"weakest_link" jsonb NOT NULL,
	"signals" jsonb NOT NULL,
	"check_on" date NOT NULL,
	"confidence" double precision NOT NULL,
	"counter_case" text,
	"counter_answer" text,
	"drop_reason" text,
	"outcome" text,
	"outcome_note" text,
	"outcome_at" timestamp with time zone,
	CONSTRAINT "investment_views_name_version_key" UNIQUE("name","version"),
	CONSTRAINT "investment_views_text_check" CHECK ("investment_views"."name" <> '' and btrim("investment_views"."claim") <> '' and btrim("investment_views"."market_believes") <> ''),
	CONSTRAINT "investment_views_chain_check" CHECK (jsonb_typeof("investment_views"."chain") = 'array' and jsonb_array_length("investment_views"."chain") between 2 and 8),
	CONSTRAINT "investment_views_weakest_link_check" CHECK (jsonb_typeof("investment_views"."weakest_link" -> 'step') = 'number' and ("investment_views"."weakest_link" ->> 'step')::int between 1 and jsonb_array_length("investment_views"."chain")),
	CONSTRAINT "investment_views_signals_check" CHECK (jsonb_typeof("investment_views"."signals") = 'array' and jsonb_array_length("investment_views"."signals") between 1 and 3),
	CONSTRAINT "investment_views_confidence_check" CHECK ("investment_views"."confidence" >= 0 and "investment_views"."confidence" <= 1),
	CONSTRAINT "investment_views_drop_reason_check" CHECK (("investment_views"."status" = 'dropped') = ("investment_views"."drop_reason" is not null)),
	CONSTRAINT "investment_views_counter_case_check" CHECK ("investment_views"."status" = 'dropped' or ("investment_views"."counter_case" is not null and "investment_views"."counter_answer" is not null)),
	CONSTRAINT "investment_views_outcome_check" CHECK (("investment_views"."outcome" is null) = ("investment_views"."outcome_note" is null) and ("investment_views"."outcome" is null) = ("investment_views"."outcome_at" is null))
);
--> statement-breakpoint
ALTER TABLE "ideal_portfolios" RENAME COLUMN "market_view" TO "rationale";--> statement-breakpoint
ALTER TABLE "ideal_portfolios" DROP CONSTRAINT "ideal_portfolios_market_view_check";--> statement-breakpoint
ALTER TABLE "ideal_portfolios" ADD COLUMN "view_weights" jsonb;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD COLUMN "views" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_views" ADD CONSTRAINT "investment_views_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "investment_views_team_session_id_idx" ON "investment_views" USING btree ("team_session_id");--> statement-breakpoint
ALTER TABLE "ideal_portfolios" ADD CONSTRAINT "ideal_portfolios_rationale_check" CHECK (btrim("ideal_portfolios"."rationale") <> '');--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_views_check" CHECK (jsonb_typeof("investment_cases"."views") = 'array' and jsonb_array_length("investment_cases"."views") <= 3 and ("investment_cases"."edge_kind" <> 'view' or jsonb_array_length("investment_cases"."views") >= 1));