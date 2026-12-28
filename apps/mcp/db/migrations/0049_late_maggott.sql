ALTER TABLE "decisions" ADD COLUMN "supersedes" uuid;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "superseded_by" uuid;