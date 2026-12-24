CREATE TABLE "suggestions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"place" text NOT NULL,
	"request" uuid NOT NULL,
	"digest" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"encrypted_change" text,
	"attempt" text,
	"encrypted_answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fetched_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "suggestions_user_id_kind_place_index" ON "suggestions" USING btree ("user_id","kind","place");--> statement-breakpoint
CREATE INDEX "suggestions_request_index" ON "suggestions" USING btree ("request");