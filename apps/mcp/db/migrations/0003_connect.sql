CREATE TABLE "connections" (
	"user_id" text NOT NULL,
	"service" text NOT NULL,
	"encrypted_values" text NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connections_user_id_service_pk" PRIMARY KEY("user_id","service")
);
--> statement-breakpoint
CREATE TABLE "server_apps" (
	"service" text PRIMARY KEY NOT NULL,
	"encrypted_values" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
