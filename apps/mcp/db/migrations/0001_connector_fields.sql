CREATE TABLE "connector_fields" (
	"user_id" text NOT NULL,
	"service" text NOT NULL,
	"field" text NOT NULL,
	"encrypted_value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connector_fields_user_id_service_field_pk" PRIMARY KEY("user_id","service","field")
);
--> statement-breakpoint
INSERT INTO "connector_fields" ("user_id", "service", "field", "encrypted_value", "updated_at")
SELECT "user_id", "service", 'apiKey', "encrypted_key", "updated_at" FROM "connector_keys";
