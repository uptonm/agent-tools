ALTER TABLE "daemons" ADD COLUMN "environment" text;--> statement-breakpoint
ALTER TABLE "daemons" ADD COLUMN "encrypted_tunnel" text;--> statement-breakpoint
ALTER TABLE "daemons" ADD COLUMN "legacy" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "daemon_environment" ON "daemons" USING btree ("user_id","environment") WHERE "daemons"."legacy"=false and "daemons"."revoked" is null;