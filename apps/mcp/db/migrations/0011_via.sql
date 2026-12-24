ALTER TABLE "activity" ADD COLUMN "via" text;--> statement-breakpoint
-- An agent has no other way in. For a machine, nobody knows any more.
UPDATE "activity" SET "via" = 'mcp' WHERE "agent_id" IS NOT NULL;