CREATE TABLE "home_box_setups" (
	"user_id" text PRIMARY KEY NOT NULL,
	"machine_id" uuid,
	"made" json,
	"encrypted_keys" text,
	"busy_until" timestamp with time zone,
	"sign_in" json
);
--> statement-breakpoint
ALTER TABLE "home_boxes" ADD COLUMN "encrypted_tunnel_token" text;--> statement-breakpoint
ALTER TABLE "home_box_setups" ADD CONSTRAINT "home_box_setups_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;