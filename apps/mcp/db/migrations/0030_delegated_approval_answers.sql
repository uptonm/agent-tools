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
CREATE INDEX "approval_answers_user_id_item_id_answered_at_index" ON "approval_answers" USING btree ("user_id","item_id","answered_at");