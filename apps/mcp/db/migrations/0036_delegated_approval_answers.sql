CREATE TABLE "approval_answers" (
	"activity_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"encrypted_answer" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "delegated_activity_id" uuid;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "worker_fetch_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "encrypted_answer_agent" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "answer_decision_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "encrypted_approved_by" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "encrypted_retry_by" text;--> statement-breakpoint
CREATE INDEX "approval_answers_user_id_item_id_answered_at_index" ON "approval_answers" USING btree ("user_id","item_id","answered_at");