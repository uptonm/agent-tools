CREATE TABLE "machine_drains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"environment" text NOT NULL,
	"name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"report" jsonb
);
--> statement-breakpoint
CREATE INDEX "machine_drains_user_id_started_at_index" ON "machine_drains" USING btree ("user_id","started_at");