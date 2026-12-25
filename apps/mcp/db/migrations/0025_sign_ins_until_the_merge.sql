CREATE TABLE "agent_sign_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"name" text NOT NULL,
	"machine_name" text NOT NULL,
	"system" text NOT NULL,
	"runs_as" text,
	"in_container" boolean,
	"root_by" text,
	"read_machine_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"checked_at" timestamp with time zone,
	"from_machine_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_sign_ins_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "agent_sign_ins_from_machine_id_unique" UNIQUE("from_machine_id")
);
--> statement-breakpoint
CREATE TABLE "said_separate" (
	"machine_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"said_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "agent_name" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "runs_as" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "in_container" boolean;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "root_by" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "reads_token_hashes" text[];--> statement-breakpoint
ALTER TABLE "agent_sign_ins" ADD CONSTRAINT "agent_sign_ins_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sign_ins" ADD CONSTRAINT "agent_sign_ins_from_machine_id_machines_id_fk" FOREIGN KEY ("from_machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "said_separate" ADD CONSTRAINT "said_separate_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_sign_ins_named" ON "agent_sign_ins" USING btree ("user_id","machine_name","name") WHERE "agent_sign_ins"."from_machine_id" is null;--> statement-breakpoint
CREATE INDEX "agent_sign_ins_agent_id_index" ON "agent_sign_ins" USING btree ("agent_id");