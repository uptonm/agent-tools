ALTER TABLE "machines" ADD COLUMN "is_home_connection" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- The one that's there already. Every other one is marked when `serve` runs with it.
UPDATE "machines" SET "is_home_connection" = true WHERE "id" IN (SELECT "machine_id" FROM "home_boxes");
