CREATE TABLE "queue_machines" (
	"user_id" text NOT NULL,
	"environment" text NOT NULL,
	"name" text NOT NULL,
	"is_primary" boolean NOT NULL,
	"capacity" integer NOT NULL,
	CONSTRAINT "queue_machines_user_id_environment_pk" PRIMARY KEY("user_id","environment")
);
--> statement-breakpoint
ALTER TABLE "machine_cordons" ADD COLUMN "drain_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "primary_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "checkpoint_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "checkpoint_branch" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "checkpoint_commit" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "checkpointed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "resumed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "previous_environment" text;