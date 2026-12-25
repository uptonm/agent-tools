DROP INDEX "runs_open_task";--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reads" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "commit" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "stops" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "went_on_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "runs_open_task" ON "runs" USING btree ("user_id","issue_id",("reads" is not null)) WHERE "runs"."ended_at" is null;