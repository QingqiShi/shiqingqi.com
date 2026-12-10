ALTER TABLE "journal_entries" RENAME TO "trade_log_entries";--> statement-breakpoint
ALTER INDEX "journal_entries_pkey" RENAME TO "trade_log_entries_pkey";--> statement-breakpoint
ALTER INDEX "journal_entries_symbol_idx" RENAME TO "trade_log_entries_symbol_idx";--> statement-breakpoint
ALTER INDEX "journal_entries_meeting_id_idx" RENAME TO "trade_log_entries_meeting_id_idx";--> statement-breakpoint
ALTER INDEX "journal_entries_entry_key_idx" RENAME TO "trade_log_entries_entry_key_idx";--> statement-breakpoint
ALTER TABLE "trade_log_entries" RENAME CONSTRAINT "journal_entries_meeting_id_meetings_id_fk" TO "trade_log_entries_meeting_id_meetings_id_fk";--> statement-breakpoint
ALTER TABLE "trade_log_entries" RENAME CONSTRAINT "journal_entries_symbol_instruments_symbol_fk" TO "trade_log_entries_symbol_instruments_symbol_fk";--> statement-breakpoint
ALTER TABLE "trade_log_entries" RENAME CONSTRAINT "journal_entries_order_id_orders_id_fk" TO "trade_log_entries_order_id_orders_id_fk";
