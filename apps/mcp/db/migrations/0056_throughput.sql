CREATE TABLE "queue_admissions" (
	"user_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"version" text NOT NULL,
	"repo" text NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"queued_at" timestamp with time zone NOT NULL,
	CONSTRAINT "queue_admissions_user_id_approved_at_issue_id_pk" PRIMARY KEY("user_id","approved_at","issue_id")
);
--> statement-breakpoint
CREATE TABLE "queue_pressure" (
	"user_id" text NOT NULL,
	"bucket" timestamp with time zone NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"machine" integer NOT NULL,
	"model" integer NOT NULL,
	CONSTRAINT "queue_pressure_user_id_bucket_pk" PRIMARY KEY("user_id","bucket")
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "task_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "picked_up_at" timestamp with time zone;