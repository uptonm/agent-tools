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
	"changed_in" text,
	"changed_at" timestamp with time zone,
	CONSTRAINT "repo_texts_user_id_folder_repo_id_path_pk" PRIMARY KEY("user_id","folder","repo_id","path")
);
--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "looked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "repo_texts" ADD CONSTRAINT "repo_texts_user_id_folder_repo_id_repo_folders_user_id_folder_repo_id_fk" FOREIGN KEY ("user_id","folder","repo_id") REFERENCES "public"."repo_folders"("user_id","folder","repo_id") ON DELETE cascade ON UPDATE no action;