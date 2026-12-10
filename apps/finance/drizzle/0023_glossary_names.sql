-- Renames: rules -> recurring_rules, connections -> provider_keys,
-- account_balance_days -> daily_balances, bank_links.bank_rows_waiting ->
-- bank_transactions_waiting, and the transaction source `rule` ->
-- `recurring_rule`. A rename keeps the data, grants, policies and triggers of
-- a table. The functions that name a table in their body are written again.
-- Use a short lock timeout: each query of an older deployment on these tables
-- waits behind the ALTER.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint

ALTER TYPE "public"."rule_unit" RENAME TO "recurring_rule_unit";--> statement-breakpoint
ALTER TYPE "public"."rule_non_business_day" RENAME TO "recurring_rule_non_business_day";--> statement-breakpoint

ALTER TABLE "rules" RENAME TO "recurring_rules";--> statement-breakpoint
ALTER TABLE "recurring_rules" RENAME CONSTRAINT "rules_pkey" TO "recurring_rules_pkey";--> statement-breakpoint
ALTER TABLE "recurring_rules" RENAME CONSTRAINT "rules_household_id_id_key" TO "recurring_rules_household_id_id_key";--> statement-breakpoint
ALTER TABLE "recurring_rules" RENAME CONSTRAINT "rules_household_id_households_id_fk" TO "recurring_rules_household_id_households_id_fk";--> statement-breakpoint
ALTER TABLE "transactions" RENAME COLUMN "rule_id" TO "recurring_rule_id";--> statement-breakpoint
ALTER TABLE "transactions" RENAME CONSTRAINT "transactions_rule_fk" TO "transactions_recurring_rule_fk";--> statement-breakpoint

ALTER TABLE "connections" RENAME TO "provider_keys";--> statement-breakpoint
ALTER TABLE "provider_keys" RENAME CONSTRAINT "connections_pkey" TO "provider_keys_pkey";--> statement-breakpoint
ALTER TABLE "provider_keys" RENAME CONSTRAINT "connections_household_id_id_key" TO "provider_keys_household_id_id_key";--> statement-breakpoint
ALTER TABLE "provider_keys" RENAME CONSTRAINT "connections_household_id_households_id_fk" TO "provider_keys_household_id_households_id_fk";--> statement-breakpoint
ALTER TABLE "bank_links" RENAME COLUMN "connection_id" TO "provider_key_id";--> statement-breakpoint
ALTER TABLE "bank_links" RENAME CONSTRAINT "bank_links_connection_fk" TO "bank_links_provider_key_fk";--> statement-breakpoint
ALTER TABLE "bank_links" RENAME COLUMN "bank_rows_waiting" TO "bank_transactions_waiting";--> statement-breakpoint

ALTER TABLE "account_balance_days" RENAME TO "daily_balances";--> statement-breakpoint
ALTER TABLE "daily_balances" RENAME CONSTRAINT "account_balance_days_account_id_day_pk" TO "daily_balances_account_id_day_pk";--> statement-breakpoint
ALTER TABLE "daily_balances" RENAME CONSTRAINT "account_balance_days_household_id_households_id_fk" TO "daily_balances_household_id_households_id_fk";--> statement-breakpoint
ALTER TABLE "daily_balances" RENAME CONSTRAINT "account_balance_days_account_fk" TO "daily_balances_account_fk";--> statement-breakpoint
ALTER INDEX "abd_household_version_idx" RENAME TO "daily_balances_household_version_idx";--> statement-breakpoint
ALTER FUNCTION "public"."queue_balance_day_drift"() RENAME TO "queue_daily_balance_drift";--> statement-breakpoint
ALTER TRIGGER "account_balance_days_insert_balance_drift" ON "daily_balances" RENAME TO "daily_balances_insert_balance_drift";--> statement-breakpoint
ALTER TRIGGER "account_balance_days_update_balance_drift" ON "daily_balances" RENAME TO "daily_balances_update_balance_drift";--> statement-breakpoint
ALTER TRIGGER "account_balance_days_delete_balance_drift" ON "daily_balances" RENAME TO "daily_balances_delete_balance_drift";--> statement-breakpoint
ALTER TRIGGER "account_balance_days_truncate_balance_drift" ON "daily_balances" RENAME TO "daily_balances_truncate_balance_drift";--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."queue_all_balance_drift"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO public.balance_drift_days (household_id, account_id, day)
  SELECT household_id, account_id, date FROM public.entries
  UNION
  SELECT household_id, account_id, "on" FROM public.valuations
  UNION
  SELECT household_id, account_id, day FROM public.daily_balances;
  RETURN NULL;
END
$$;--> statement-breakpoint

-- The owner of `transactions` runs this migration. FORCE ROW LEVEL SECURITY
-- applies the policy to the owner too, thus the UPDATE finds no rows. Remove
-- FORCE for the UPDATE only.
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_source_check";--> statement-breakpoint
ALTER TABLE "transactions" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "transactions" SET "source" = 'recurring_rule' WHERE "source" = 'rule';--> statement-breakpoint
ALTER TABLE "transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_source_check" CHECK ("transactions"."source" in ('manual', 'recurring_rule', 'bank', 'import'));
