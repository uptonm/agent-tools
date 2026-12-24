CREATE TABLE "agent_part_levels" (
	"agent_id" uuid NOT NULL,
	"part" text NOT NULL,
	"level" text NOT NULL,
	"service_level" text NOT NULL,
	CONSTRAINT "agent_part_levels_agent_id_part_pk" PRIMARY KEY("agent_id","part")
);
--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "allowed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_part_levels" ADD CONSTRAINT "agent_part_levels_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Everyone who's in stays in.
UPDATE "agents" SET "allowed_at" = "approved_at";--> statement-breakpoint
-- An app's one level becomes the level of each of its parts.
INSERT INTO "agent_part_levels" ("agent_id", "part", "level", "service_level")
SELECT "agent_id", coalesce("parts"."part", "agent_levels"."service"), "level", "level"
FROM "agent_levels" LEFT JOIN (VALUES
	('google', 'google/gmail'),
	('google', 'google/calendar'),
	('google', 'google/drive'),
	('assistant', 'assistant/lights'),
	('assistant', 'assistant/home'),
	('assistant', 'assistant/cameras'),
	('assistant', 'assistant/templates'),
	('protect', 'protect/cameras'),
	('protect', 'protect/devices'),
	('sonos', 'sonos/speakers'),
	('sonos', 'sonos/links'),
	('unifi', 'unifi/network'),
	('unifi', 'unifi/clients')
) AS "parts" ("service", "part") ON "parts"."service" = "agent_levels"."service";
