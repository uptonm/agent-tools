CREATE TABLE "home_boxes" (
	"user_id" text PRIMARY KEY NOT NULL,
	"machine_id" uuid NOT NULL,
	"address" text NOT NULL,
	"access_id" text NOT NULL,
	"encrypted_access_secret" text NOT NULL,
	"access_expires_on" date,
	"encrypted_token" text NOT NULL,
	"last_seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "home_boxes" ADD CONSTRAINT "home_boxes_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;