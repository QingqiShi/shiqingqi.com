ALTER TABLE "machines" RENAME TO "macs";--> statement-breakpoint
ALTER TABLE "macs" RENAME COLUMN "machine_id" TO "mac_id";--> statement-breakpoint
ALTER TABLE "macs" RENAME CONSTRAINT "machines_pkey" TO "macs_pkey";--> statement-breakpoint
ALTER TABLE "macs" RENAME CONSTRAINT "machines_user_id_accounts_id_fk" TO "macs_user_id_accounts_id_fk";--> statement-breakpoint
ALTER INDEX "machines_active_key_idx" RENAME TO "macs_active_key_idx";--> statement-breakpoint
ALTER TABLE "buddy_usage_days" RENAME COLUMN "machine_id" TO "mac_id";--> statement-breakpoint
ALTER TABLE "buddy_usage_days" RENAME CONSTRAINT "buddy_usage_days_user_id_machine_id_day_pk" TO "buddy_usage_days_user_id_mac_id_day_pk";--> statement-breakpoint
ALTER TABLE "buddy_usage_models" RENAME COLUMN "machine_id" TO "mac_id";--> statement-breakpoint
ALTER TABLE "buddy_usage_models" RENAME CONSTRAINT "buddy_usage_models_user_id_machine_id_day_model_rate_pk" TO "buddy_usage_models_user_id_mac_id_day_model_rate_pk";--> statement-breakpoint
ALTER TABLE "accounts" RENAME COLUMN "name" TO "public_id";--> statement-breakpoint
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_name_unique" TO "accounts_public_id_unique";--> statement-breakpoint
ALTER TABLE "accounts" RENAME COLUMN "visitor_fed" TO "page_watered";--> statement-breakpoint
ALTER TABLE "accounts" RENAME COLUMN "visitor_patted" TO "page_patted";
