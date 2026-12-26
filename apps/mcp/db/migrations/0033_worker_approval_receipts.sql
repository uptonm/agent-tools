ALTER TABLE "approvals" ADD COLUMN "worker_fetch_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "encrypted_retry_by" text;