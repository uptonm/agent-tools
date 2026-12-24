CREATE TABLE "jobs" (
	"name" text PRIMARY KEY NOT NULL,
	"held_until" timestamp with time zone,
	"ran_at" timestamp with time zone,
	"failed_at" timestamp with time zone
);
