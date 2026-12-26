CREATE UNLOGGED TABLE "queue_power_signals" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"available_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "queue_machines" ADD COLUMN "power_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "queue_machines" ADD COLUMN "power_token_hash" text;--> statement-breakpoint
ALTER TABLE "queue_machines" ADD CONSTRAINT "queue_machines_power_token_hash_unique" UNIQUE("power_token_hash");