ALTER TABLE "queue_settings" ADD COLUMN "dispatch_order" jsonb;--> statement-breakpoint
ALTER TABLE "queue_settings" ADD COLUMN "skipped" jsonb;