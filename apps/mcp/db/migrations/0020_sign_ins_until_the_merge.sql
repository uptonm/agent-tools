CREATE TABLE "agent_sign_ins" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"name" text NOT NULL,
	"machine_name" text NOT NULL,
	"system" text NOT NULL,
	"runs_as" text NOT NULL,
	"in_container" boolean NOT NULL,
	"root_by" text,
	"read_machine_id" uuid,
	"checked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_sign_ins_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "agent_sign_ins_user_id_machine_name_name_unique" UNIQUE("user_id","machine_name","name")
);
--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "agent_name" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "runs_as" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "in_container" boolean;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "root_by" text;--> statement-breakpoint
ALTER TABLE "machine_requests" ADD COLUMN "reads_token_hash" text;--> statement-breakpoint
ALTER TABLE "agent_sign_ins" ADD CONSTRAINT "agent_sign_ins_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sign_ins" ADD CONSTRAINT "agent_sign_ins_read_machine_id_machines_id_fk" FOREIGN KEY ("read_machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;