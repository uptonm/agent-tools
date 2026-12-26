CREATE TABLE "artifact_provisioning" (
	"project_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"cloudflare_authorization_id" uuid NOT NULL,
	"encrypted_token_id" text,
	"verified" boolean DEFAULT false NOT NULL,
	"check_after" timestamp with time zone NOT NULL
);
