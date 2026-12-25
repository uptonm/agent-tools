CREATE TABLE "queue_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"workers" integer NOT NULL,
	"models" json NOT NULL,
	"projects" json NOT NULL,
	"told_low_at" timestamp with time zone,
	"rests_since" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"task" text NOT NULL,
	"plan" text NOT NULL,
	"attempt" integer NOT NULL,
	"model" text NOT NULL,
	"worker_run" text,
	"state" text NOT NULL,
	"encrypted_text" text NOT NULL,
	"version" text NOT NULL,
	"encrypted_question" text,
	"encrypted_answer" text,
	"encrypted_report" text,
	"pull_request" text,
	"model_back_at" timestamp with time zone,
	"last_words" text,
	"heard_at" timestamp with time zone,
	"told_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"version" text NOT NULL,
	"plan" text NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"added_by_run_id" uuid
);
--> statement-breakpoint
CREATE TABLE "kept_approvals" (
	"user_id" text NOT NULL,
	"folder" text NOT NULL,
	"repo_id" bigint NOT NULL,
	"path" text NOT NULL,
	"blob" text NOT NULL,
	CONSTRAINT "kept_approvals_user_id_folder_repo_id_path_pk" PRIMARY KEY("user_id","folder","repo_id","path")
);
--> statement-breakpoint
CREATE TABLE "repo_folders" (
	"user_id" text NOT NULL,
	"folder" text NOT NULL,
	"repo_id" bigint NOT NULL,
	"name" text NOT NULL,
	"branch" text NOT NULL,
	"is_archived" boolean NOT NULL,
	"pushed_at" timestamp with time zone,
	"commit" text,
	"tree" text,
	"read_at" timestamp with time zone,
	"problem" text,
	"skipped_at" timestamp with time zone,
	"gone_since" timestamp with time zone,
	CONSTRAINT "repo_folders_user_id_folder_repo_id_pk" PRIMARY KEY("user_id","folder","repo_id")
);
--> statement-breakpoint
CREATE TABLE "repo_looks" (
	"user_id" text NOT NULL,
	"folder" text NOT NULL,
	"turn" uuid NOT NULL,
	"looked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "repo_looks_user_id_folder_pk" PRIMARY KEY("user_id","folder")
);
--> statement-breakpoint
CREATE TABLE "repo_texts" (
	"user_id" text NOT NULL,
	"folder" text NOT NULL,
	"repo_id" bigint NOT NULL,
	"path" text NOT NULL,
	"blob" text,
	"encrypted_text" text,
	"encrypted_about" text NOT NULL,
	"approved_blob" text,
	"encrypted_approved" text,
	"first_blob" text,
	"changed_in" text,
	"changed_at" timestamp with time zone,
	CONSTRAINT "repo_texts_user_id_folder_repo_id_path_pk" PRIMARY KEY("user_id","folder","repo_id","path")
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "encrypted_ending" text;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "looked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "repo_texts" ADD CONSTRAINT "repo_texts_user_id_folder_repo_id_repo_folders_user_id_folder_repo_id_fk" FOREIGN KEY ("user_id","folder","repo_id") REFERENCES "public"."repo_folders"("user_id","folder","repo_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "runs_open_task" ON "runs" USING btree ("user_id","issue_id") WHERE "runs"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "runs_user_id_ended_at_index" ON "runs" USING btree ("user_id","ended_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_user_id_issue_id_index" ON "tasks" USING btree ("user_id","issue_id");