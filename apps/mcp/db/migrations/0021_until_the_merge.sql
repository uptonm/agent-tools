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
CREATE TABLE "made" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"try_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"digest" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_counts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"cant_move" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"needs" json NOT NULL,
	"for_agent_id" uuid,
	"added_by_agent_id" uuid,
	"changed_by_agent_id" uuid,
	"changed_at" timestamp with time zone,
	"allowed_at" timestamp with time zone,
	"tries_from" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_changed_whole" CHECK (("tasks"."changed_by_agent_id" is null) = ("tasks"."changed_at" is null))
);
--> statement-breakpoint
CREATE TABLE "tries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" uuid,
	"machine_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"heard_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"ending" text,
	"settled_at" timestamp with time zone,
	"encrypted_where" text,
	"encrypted_report" text,
	"missing" json,
	CONSTRAINT "tries_one_taker" CHECK (("tries"."agent_id" is null) <> ("tries"."machine_id" is null)),
	CONSTRAINT "tries_ended_whole" CHECK (("tries"."ended_at" is null) = ("tries"."ending" is null))
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "encrypted_ending" text;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "looked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "repo_texts" ADD CONSTRAINT "repo_texts_user_id_folder_repo_id_repo_folders_user_id_folder_repo_id_fk" FOREIGN KEY ("user_id","folder","repo_id") REFERENCES "public"."repo_folders"("user_id","folder","repo_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made" ADD CONSTRAINT "made_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made" ADD CONSTRAINT "made_try_id_tries_id_fk" FOREIGN KEY ("try_id") REFERENCES "public"."tries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_for_agent_id_agents_id_fk" FOREIGN KEY ("for_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_added_by_agent_id_agents_id_fk" FOREIGN KEY ("added_by_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_changed_by_agent_id_agents_id_fk" FOREIGN KEY ("changed_by_agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tries" ADD CONSTRAINT "tries_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tries" ADD CONSTRAINT "tries_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tries" ADD CONSTRAINT "tries_machine_id_machines_id_fk" FOREIGN KEY ("machine_id") REFERENCES "public"."machines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "made_task_id_digest_index" ON "made" USING btree ("task_id","digest");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_user_id_issue_id_index" ON "tasks" USING btree ("user_id","issue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tries_open_task" ON "tries" USING btree ("task_id") WHERE "tries"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "tries_open_agent" ON "tries" USING btree ("agent_id") WHERE "tries"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "tries_user_id_ended_at_index" ON "tries" USING btree ("user_id","ended_at");