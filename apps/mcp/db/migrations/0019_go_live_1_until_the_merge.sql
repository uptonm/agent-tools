CREATE TABLE "jobs" (
	"name" text PRIMARY KEY NOT NULL,
	"held_until" timestamp with time zone,
	"ran_at" timestamp with time zone,
	"failed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"about" text NOT NULL,
	"encrypted_title" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"answer" text,
	"encrypted_words" text,
	"encrypted_version" text,
	"tries" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone,
	"encrypted_problem" text,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"is_on" boolean DEFAULT true NOT NULL,
	"encrypted_subscription" text,
	"unseen" integer DEFAULT 0 NOT NULL,
	"sounded_at" timestamp with time zone,
	"last_path" text,
	"last_at" timestamp with time zone,
	"failures" integer DEFAULT 0 NOT NULL,
	"failed_since" timestamp with time zone,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "decisions_user_id_created_at_index" ON "decisions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "decisions_waiting" ON "decisions" USING btree ("user_id","kind","about") WHERE "decisions"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "devices_user_id_index" ON "devices" USING btree ("user_id");