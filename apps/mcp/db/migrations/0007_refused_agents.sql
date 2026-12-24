CREATE TABLE "refused_agents" (
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"returns_to" text NOT NULL,
	"issued_for" text,
	"last_tried_at" timestamp with time zone NOT NULL,
	CONSTRAINT "refused_agents_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
