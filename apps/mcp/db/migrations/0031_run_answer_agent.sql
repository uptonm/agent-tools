ALTER TABLE "runs" ADD COLUMN "encrypted_answer_agent" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "answer_decision_id" uuid;