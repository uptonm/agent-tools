ALTER TABLE "decisions" ADD COLUMN "encrypted_context" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "worker_turn" jsonb;