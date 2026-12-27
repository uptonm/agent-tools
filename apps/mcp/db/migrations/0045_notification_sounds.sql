CREATE TABLE "notification_sounds" (
	"user_id" text NOT NULL,
	"reason" text NOT NULL,
	"muted" boolean NOT NULL,
	CONSTRAINT "notification_sounds_user_id_reason_pk" PRIMARY KEY("user_id","reason")
);
--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "sound_muted" boolean DEFAULT false NOT NULL;