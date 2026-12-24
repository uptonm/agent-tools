CREATE TABLE "agent_levels" (
	"agent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"level" text NOT NULL,
	CONSTRAINT "agent_levels_agent_id_service_pk" PRIMARY KEY("agent_id","service")
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"returns_to" text NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"disconnected_at" timestamp with time zone,
	CONSTRAINT "agents_user_id_client_id_unique" UNIQUE("user_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "activity" ALTER COLUMN "machine_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_levels" ADD CONSTRAINT "agent_levels_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_one_caller" CHECK (num_nonnulls("activity"."machine_id", "activity"."agent_id") = 1);