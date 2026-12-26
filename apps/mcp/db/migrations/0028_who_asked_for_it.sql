ALTER TABLE "decisions" ADD COLUMN "asked_by" json;--> statement-breakpoint
ALTER TABLE "repo_looks" ADD COLUMN "has_leftovers" boolean DEFAULT false NOT NULL;