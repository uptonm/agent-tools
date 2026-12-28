ALTER TABLE "runs" ADD COLUMN "session" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "fixing_at" timestamp with time zone;