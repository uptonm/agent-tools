ALTER TABLE "home_boxes" ADD COLUMN "health" json;--> statement-breakpoint
ALTER TABLE "home_boxes" ADD COLUMN "health_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "home_boxes" ADD COLUMN "access_saved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "home_boxes" ADD COLUMN "token_saved_at" timestamp with time zone;