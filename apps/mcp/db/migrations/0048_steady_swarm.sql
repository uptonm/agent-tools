CREATE TABLE "github_personal_tokens" (
	"user_id" text PRIMARY KEY NOT NULL,
	"service" text DEFAULT 'github' NOT NULL,
	"version" text NOT NULL,
	"encrypted_token" text NOT NULL,
	"encrypted_metadata" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "github_personal_tokens" ADD CONSTRAINT "github_personal_tokens_user_id_service_connections_user_id_service_fk" FOREIGN KEY ("user_id","service") REFERENCES "public"."connections"("user_id","service") ON DELETE cascade ON UPDATE no action;