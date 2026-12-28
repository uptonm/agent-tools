CREATE TABLE "worker_task_origins" (
	"user_id" text NOT NULL,
	"issue_id" text NOT NULL,
	"run_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "worker_task_origins_user_id_issue_id_index" ON "worker_task_origins" USING btree ("user_id","issue_id");