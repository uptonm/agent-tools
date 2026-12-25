CREATE TABLE "agent_api_groups" (
	"agent_id" uuid NOT NULL,
	"group" text NOT NULL,
	"reads" text NOT NULL,
	"writes" text NOT NULL,
	"up_to" integer NOT NULL,
	CONSTRAINT "agent_api_groups_agent_id_group_pk" PRIMARY KEY("agent_id","group")
);
--> statement-breakpoint
ALTER TABLE "agent_tools" ADD COLUMN "since" integer;--> statement-breakpoint
ALTER TABLE "agent_api_groups" ADD CONSTRAINT "agent_api_groups_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;