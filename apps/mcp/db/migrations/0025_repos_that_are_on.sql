CREATE TABLE "connection_picks" (
	"user_id" text NOT NULL,
	"service" text NOT NULL,
	"item_id" text NOT NULL,
	"name" text NOT NULL,
	"picked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connection_picks_user_id_service_item_id_pk" PRIMARY KEY("user_id","service","item_id")
);
--> statement-breakpoint
ALTER TABLE "connection_picks" ADD CONSTRAINT "connection_picks_user_id_service_connections_user_id_service_fk" FOREIGN KEY ("user_id","service") REFERENCES "public"."connections"("user_id","service") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Until now, everything that the App can see was on. The owner uses those repos where they have approved a spec, so those stay on, and so do those of the queue, below. All the others start off.
INSERT INTO "connection_picks" ("user_id", "service", "item_id", "name")
SELECT "folders"."user_id", 'github', "folders"."repo_id"::text, "folders"."name"
FROM "repo_folders" AS "folders"
JOIN "connections" ON "connections"."user_id" = "folders"."user_id" AND "connections"."service" = 'github'
WHERE EXISTS (
	SELECT 1 FROM "repo_texts" AS "texts"
	WHERE "texts"."user_id" = "folders"."user_id"
		AND "texts"."folder" = "folders"."folder"
		AND "texts"."repo_id" = "folders"."repo_id"
		AND "texts"."approved_blob" IS NOT NULL
)
	AND "folders"."gone_since" IS NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- The repos of the projects in the queue stay on too: the owner picked those, and workers write there. The queue only has their names. So one that Specs never read stays off, and so does one whose name fits several.
INSERT INTO "connection_picks" ("user_id", "service", "item_id", "name")
SELECT "folders"."user_id", 'github', min("folders"."repo_id")::text, min("folders"."name")
FROM "queue_settings" AS "queue"
CROSS JOIN LATERAL json_array_elements("queue"."projects") AS "picked"
JOIN "repo_folders" AS "folders" ON "folders"."user_id" = "queue"."user_id"
	AND lower('github.com/' || "folders"."name") = lower("picked" ->> 'repo')
	AND "folders"."gone_since" IS NULL
JOIN "connections" ON "connections"."user_id" = "folders"."user_id" AND "connections"."service" = 'github'
GROUP BY "folders"."user_id", lower("folders"."name")
HAVING count(DISTINCT "folders"."repo_id") = 1
ON CONFLICT DO NOTHING;
