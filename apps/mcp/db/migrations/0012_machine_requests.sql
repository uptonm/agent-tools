CREATE TABLE "machine_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"token_hash" text NOT NULL,
	"name" text NOT NULL,
	"system" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"network" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "machine_requests_code_unique" UNIQUE("code"),
	CONSTRAINT "machine_requests_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "wrong_machine_codes" (
	"user_id" text NOT NULL,
	"tried_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "machine_requests_network_created_at_index" ON "machine_requests" USING btree ("network","created_at");--> statement-breakpoint
CREATE INDEX "machine_requests_created_at_index" ON "machine_requests" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "wrong_machine_codes_user_id_tried_at_index" ON "wrong_machine_codes" USING btree ("user_id","tried_at");