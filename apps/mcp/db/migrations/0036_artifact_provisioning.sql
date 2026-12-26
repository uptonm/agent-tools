CREATE TABLE "artifact_provisioning" (
	"project_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"cloudflare_connected_at" timestamp with time zone NOT NULL,
	"encrypted_prior_token_ids" text,
	"encrypted_token_receipt" text,
	"revoked" boolean DEFAULT false NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"check_after" timestamp with time zone NOT NULL
);
