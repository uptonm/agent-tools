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
--> statement-breakpoint
-- Older builds replace permissions by deleting the columns. Clear the API
-- grants with them even when the build does not know the new table.
CREATE FUNCTION clear_api_groups_when_replacing_columns() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM agent_api_groups
    WHERE agent_id IN (SELECT agent_id FROM replaced_columns);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER clear_api_groups
  AFTER DELETE ON agent_columns
  REFERENCING OLD TABLE AS replaced_columns
  FOR EACH STATEMENT EXECUTE FUNCTION clear_api_groups_when_replacing_columns();
