CREATE TABLE "messages_to_owner" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"digest" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"encrypted_words" text NOT NULL,
	"encrypted_answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "message_sounded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages_to_owner" ADD CONSTRAINT "messages_to_owner_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_to_owner_agent_id_created_at_index" ON "messages_to_owner" USING btree ("agent_id","created_at");