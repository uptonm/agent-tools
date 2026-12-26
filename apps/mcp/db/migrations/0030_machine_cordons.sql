CREATE TABLE "machine_cordons" (
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"environments" text[] NOT NULL,
	CONSTRAINT "machine_cordons_user_id_name_pk" PRIMARY KEY("user_id","name")
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "start_environment" text;