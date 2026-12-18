CREATE TABLE "screen_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"team_session_id" uuid,
	"written_by" text NOT NULL,
	"conditions" jsonb NOT NULL,
	"mover_move_pct" double precision NOT NULL,
	"mover_min_market_value_usd" double precision NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "screen_criteria_conditions_check" CHECK (jsonb_typeof("screen_criteria"."conditions") = 'array' and jsonb_array_length("screen_criteria"."conditions") between 1 and 8),
	CONSTRAINT "screen_criteria_movers_check" CHECK ("screen_criteria"."mover_move_pct" > 0 and "screen_criteria"."mover_min_market_value_usd" >= 0),
	CONSTRAINT "screen_criteria_reason_check" CHECK (btrim("screen_criteria"."reason") <> '')
);
--> statement-breakpoint
ALTER TABLE "investment_cases" DROP CONSTRAINT "investment_cases_text_check";--> statement-breakpoint
ALTER TABLE "investment_cases" DROP CONSTRAINT "investment_cases_wrong_if_check";--> statement-breakpoint
ALTER TABLE "investment_cases" DROP CONSTRAINT "investment_cases_scenarios_check";--> statement-breakpoint
ALTER TABLE "investment_cases" DROP CONSTRAINT "investment_cases_edge_check";--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "market_believes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "proof" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "proof_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "wrong_if" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "downside_price" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "downside_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "base_price" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "base_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "upside_price" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "upside_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "confidence" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ALTER COLUMN "main_risk" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD COLUMN "watch_reason" text;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD COLUMN "waiting_for" jsonb;--> statement-breakpoint
ALTER TABLE "investment_cases" ADD COLUMN "look_again_if" jsonb;--> statement-breakpoint
ALTER TABLE "screen_criteria" ADD CONSTRAINT "screen_criteria_team_session_id_team_sessions_id_fk" FOREIGN KEY ("team_session_id") REFERENCES "public"."team_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "screen_criteria_written_at_idx" ON "screen_criteria" USING btree ("written_at");--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_own_check" CHECK ("investment_cases"."decision" <> 'own' or ("investment_cases"."market_believes" is not null and "investment_cases"."why_wrong" is not null and "investment_cases"."edge_kind" is not null and "investment_cases"."proof" is not null and "investment_cases"."proof_by" is not null and "investment_cases"."wrong_if" is not null and "investment_cases"."downside_price" is not null and "investment_cases"."confidence" is not null and "investment_cases"."main_risk" is not null));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_kind_check" CHECK (("investment_cases"."decision" = 'watch' or ("investment_cases"."watch_reason" is null and "investment_cases"."waiting_for" is null)) and ("investment_cases"."decision" = 'pass' or "investment_cases"."look_again_if" is null));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_watch_check" CHECK ("investment_cases"."decision" <> 'watch' or ("investment_cases"."watch_reason" is not null and "investment_cases"."waiting_for" is not null and num_nonnulls("investment_cases"."market_believes", "investment_cases"."why_wrong", "investment_cases"."proof", "investment_cases"."proof_by", "investment_cases"."wrong_if", "investment_cases"."main_risk") = 0) or ("investment_cases"."watch_reason" is null and "investment_cases"."waiting_for" is null and num_nonnulls("investment_cases"."market_believes", "investment_cases"."why_wrong", "investment_cases"."proof", "investment_cases"."proof_by", "investment_cases"."wrong_if", "investment_cases"."main_risk", "investment_cases"."downside_price") = 7));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_pass_check" CHECK ("investment_cases"."decision" <> 'pass' or ("investment_cases"."look_again_if" is not null and num_nonnulls("investment_cases"."market_believes", "investment_cases"."why_wrong", "investment_cases"."proof", "investment_cases"."proof_by", "investment_cases"."wrong_if", "investment_cases"."main_risk", "investment_cases"."downside_price") = 0) or ("investment_cases"."look_again_if" is null and num_nonnulls("investment_cases"."market_believes", "investment_cases"."proof", "investment_cases"."proof_by", "investment_cases"."wrong_if", "investment_cases"."main_risk", "investment_cases"."downside_price") = 6));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_waiting_for_check" CHECK ("investment_cases"."waiting_for" is null or (jsonb_typeof("investment_cases"."waiting_for") = 'array' and jsonb_array_length("investment_cases"."waiting_for") between 1 and 3));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_look_again_if_check" CHECK ("investment_cases"."look_again_if" is null or (jsonb_typeof("investment_cases"."look_again_if") = 'array' and jsonb_array_length("investment_cases"."look_again_if") between 1 and 3));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_text_check" CHECK (btrim("investment_cases"."market_believes") <> '' and btrim("investment_cases"."why_wrong") <> '' and btrim("investment_cases"."proof") <> '' and "investment_cases"."main_risk" <> '' and btrim("investment_cases"."watch_reason") <> '');--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_wrong_if_check" CHECK ("investment_cases"."wrong_if" is null or (jsonb_typeof("investment_cases"."wrong_if") = 'array' and jsonb_array_length("investment_cases"."wrong_if") between 1 and 3));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_scenarios_check" CHECK (num_nonnulls("investment_cases"."downside_price", "investment_cases"."downside_by", "investment_cases"."base_price", "investment_cases"."base_by", "investment_cases"."upside_price", "investment_cases"."upside_by", "investment_cases"."confidence") in (0, 7) and ("investment_cases"."downside_price" is null or ("investment_cases"."downside_price" > 0 and "investment_cases"."downside_price" <= "investment_cases"."base_price" and "investment_cases"."base_price" <= "investment_cases"."upside_price")));--> statement-breakpoint
ALTER TABLE "investment_cases" ADD CONSTRAINT "investment_cases_edge_check" CHECK (("investment_cases"."why_wrong" is null) = ("investment_cases"."edge_kind" is null));