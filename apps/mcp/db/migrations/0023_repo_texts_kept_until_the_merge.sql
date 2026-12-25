CREATE TABLE "kept_approvals" (
	"user_id" text NOT NULL,
	"folder" text NOT NULL,
	"repo_id" bigint NOT NULL,
	"path" text NOT NULL,
	"blob" text NOT NULL,
	CONSTRAINT "kept_approvals_user_id_folder_repo_id_path_pk" PRIMARY KEY("user_id","folder","repo_id","path")
);
