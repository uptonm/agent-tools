CREATE TABLE "agent_profiles" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"picture" text
);
--> statement-breakpoint
ALTER TABLE "agent_profiles" ADD CONSTRAINT "agent_profiles_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;