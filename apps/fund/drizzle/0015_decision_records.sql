CREATE TABLE "cash_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"team_session_id" uuid,
	"written_by" text NOT NULL,
	"view" text NOT NULL,
	"check_on" date NOT NULL,
	"cash_share_at_writing" double precision NOT NULL,
	"benchmark_close_at_writing" double precision NOT NULL,
	"benchmark_close_date" date NOT NULL,
	"outcome" text,
	"outcome_note" text,
	"outcome_at" timestamp with time zone,
	CONSTRAINT "cash_views_view_check" CHECK (btrim("cash_views"."view") <> ''),
	CONSTRAINT "cash_views_outcome_check" CHECK (("cash_views"."outcome" is null) = ("cash_views"."outcome_note" is null) and ("cash_views"."outcome" is null) = ("cash_views"."outcome_at" is null))
);
--> statement-breakpoint
CREATE TABLE "ideal_portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_session_id" uuid NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"written_by" text NOT NULL,
	"items" jsonb NOT NULL,
	"market_view" text NOT NULL,
	"differences" jsonb,
	CONSTRAINT "ideal_portfolios_team_session_id_unique" UNIQUE("team_session_id"),
	CONSTRAINT "ideal_portfolios_market_view_check" CHECK (btrim("ideal_portfolios"."market_view") <> '')
);
--> statement-breakpoint
CREATE TABLE "investment_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"symbol" text NOT NULL,
	"version" integer NOT NULL,
	"decision" text NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"team_session_id" uuid,
	"written_by" text NOT NULL,
	"market_believes" text NOT NULL,
	"why_wrong" text NOT NULL,
	"edge_kind" text NOT NULL,
	"proof" text NOT NULL,
	"proof_by" date NOT NULL,
	"wrong_if" jsonb NOT NULL,
	"downside_price" double precision NOT NULL,
	"downside_by" date NOT NULL,
	"base_price" double precision NOT NULL,
	"base_by" date NOT NULL,
	"upside_price" double precision NOT NULL,
	"upside_by" date NOT NULL,
	"confidence" double precision NOT NULL,
	"main_risk" text NOT NULL,
	"bear_case" text,
	"bear_answer" text,
	"pass_reason" text,
	"price_at_writing" double precision NOT NULL,
	"price_date" date NOT NULL,
	"outcome" text,
	"outcome_note" text,
	"outcome_at" timestamp with time zone,
	CONSTRAINT "investment_cases_symbol_version_key" UNIQUE("symbol","version"),
	CONSTRAINT "investment_cases_text_check" CHECK (btrim("investment_cases"."market_believes") <> '' and btrim("investment_cases"."why_wrong") <> '' and btrim("investment_cases"."proof") <> '' and "investment_cases"."main_risk" <> ''),
	CONSTRAINT "investment_cases_wrong_if_check" CHECK (jsonb_typeof("investment_cases"."wrong_if") = 'array' and jsonb_array_length("investment_cases"."wrong_if") between 1 and 3),
	CONSTRAINT "investment_cases_scenarios_check" CHECK ("investment_cases"."downside_price" > 0 and "investment_cases"."downside_price" <= "investment_cases"."base_price" and "investment_cases"."base_price" <= "investment_cases"."upside_price"),
	CONSTRAINT "investment_cases_confidence_check" CHECK ("investment_cases"."confidence" >= 0 and "investment_cases"."confidence" <= 1),
	CONSTRAINT "investment_cases_pass_reason_check" CHECK (("investment_cases"."decision" = 'pass') = ("investment_cases"."pass_reason" is not null)),
	CONSTRAINT "investment_cases_price_check" CHECK ("investment_cases"."price_at_writing" > 0),
	CONSTRAINT "investment_cases_outcome_check" CHECK (("investment_cases"."outcome" is null) = ("investment_cases"."outcome_note" is null) and ("investment_cases"."outcome" is null) = ("investment_cases"."outcome_at" is null))
);
--> statement-breakpoint
ALTER TABLE "cash_views" ADD CONSTRAINT "cash_views_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideal_portfolios" ADD CONSTRAINT "ideal_portfolios_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_symbol_instruments_symbol_fk" FOREIGN KEY ("symbol") REFERENCES "public"."instruments"("symbol") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_views_written_at_idx" ON "cash_views" USING btree ("written_at");--> statement-breakpoint
CREATE INDEX "investment_cases_team_session_id_idx" ON "investment_cases" USING btree ("team_session_id");