CREATE TABLE "spec_pulls" (
	"suggestion_id" uuid PRIMARY KEY NOT NULL,
	"encrypted_pull" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spec_reviews" (
	"batch_key" text PRIMARY KEY NOT NULL,
	"suggestion_id" uuid NOT NULL,
	"encrypted_receipt" text NOT NULL,
	"posted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "spec_pulls" ADD CONSTRAINT "spec_pulls_suggestion_id_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."suggestions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spec_reviews" ADD CONSTRAINT "spec_reviews_suggestion_id_spec_pulls_suggestion_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."spec_pulls"("suggestion_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "spec_reviews_suggestion_id_index" ON "spec_reviews" USING btree ("suggestion_id");