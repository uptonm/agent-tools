CREATE TABLE "daemons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"allowed" jsonb NOT NULL,
	"report" jsonb,
	"environment" text,
	"encrypted_tunnel" text,
	"legacy" boolean DEFAULT false NOT NULL,
	"seen" timestamp with time zone,
	"revoked" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "daemons" ADD CONSTRAINT "daemons_id_machines_id_fk" FOREIGN KEY ("id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "daemon_environment" ON "daemons" USING btree ("user_id","environment") WHERE "daemons"."legacy"=false and "daemons"."revoked" is null;