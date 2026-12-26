CREATE TABLE "machine_cordons" (
	"user_id" text NOT NULL,
	"target" text NOT NULL,
	"name" text NOT NULL,
	"environment" text,
	CONSTRAINT "machine_cordons_user_id_target_pk" PRIMARY KEY("user_id","target")
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "start_environment" text;
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "cordoned_machines" text[];
