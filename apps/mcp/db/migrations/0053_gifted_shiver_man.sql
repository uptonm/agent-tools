CREATE TABLE "daemons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"allowed" jsonb NOT NULL,
	"report" jsonb,
	"seen" timestamp with time zone,
	"revoked" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "daemons" ADD CONSTRAINT "daemons_id_machines_id_fk" FOREIGN KEY ("id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;