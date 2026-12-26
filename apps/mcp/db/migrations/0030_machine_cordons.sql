CREATE TABLE "machine_cordons" (
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"environment" text NOT NULL,
	CONSTRAINT "machine_cordons_user_id_environment_pk" PRIMARY KEY("user_id","environment")
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "start_environment" text;
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "pending_launches" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "cordoned_machines" text[];
