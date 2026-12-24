CREATE TABLE "agent_columns" (
	"agent_id" uuid NOT NULL,
	"part" text NOT NULL,
	"reads" text NOT NULL,
	"writes" text NOT NULL,
	"level" text NOT NULL,
	CONSTRAINT "agent_columns_agent_id_part_pk" PRIMARY KEY("agent_id","part")
);
--> statement-breakpoint
CREATE TABLE "agent_tools" (
	"agent_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"setting" text NOT NULL,
	CONSTRAINT "agent_tools_agent_id_tool_pk" PRIMARY KEY("agent_id","tool")
);
--> statement-breakpoint
ALTER TABLE "presets" ADD COLUMN "permissions" json;--> statement-breakpoint
ALTER TABLE "agent_columns" ADD CONSTRAINT "agent_columns_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_tools" ADD CONSTRAINT "agent_tools_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- What agents and presets have now stays the same. Off, Look, Ask and Allow of
-- a part become its Reads and Writes. On Allow, these tools asked each time, so
-- they're set to Ask by themselves. In Sonos and Spotify none are: the owner
-- chose Allow there and didn't expect to be asked. A file straight onto the
-- default branch was a part of github_write_file, and now has a tool of its own.
WITH "asked" ("part", "tool") AS (VALUES
	('github', 'github_write_file_to_default_branch'),
	('github', 'github_create_release'),
	('github', 'github_delete_branch'),
	('github', 'github_start_workflow'),
	('github', 'github_cancel_workflow'),
	('linear', 'linear_delete_issue'),
	('linear', 'linear_unlink_issues'),
	('linear', 'linear_update_comment'),
	('linear', 'linear_create_project_update'),
	('linear', 'linear_delete_document'),
	('google/gmail', 'google_gmail_modify_messages'),
	('google/gmail', 'google_gmail_trash_messages'),
	('google/gmail', 'google_gmail_untrash_messages'),
	('google/gmail', 'google_gmail_delete_label'),
	('google/gmail', 'google_gmail_create_filter'),
	('google/gmail', 'google_gmail_delete_filter'),
	('google/gmail', 'google_gmail_update_draft'),
	('google/gmail', 'google_gmail_send_draft'),
	('google/gmail', 'google_gmail_send_message'),
	('google/gmail', 'google_gmail_reply'),
	('google/gmail', 'google_gmail_forward'),
	('google/calendar', 'google_calendar_create_event'),
	('google/calendar', 'google_calendar_create_meeting'),
	('google/calendar', 'google_calendar_update_event'),
	('google/calendar', 'google_calendar_delete_event'),
	('google/calendar', 'google_calendar_respond_to_invitation'),
	('google/drive', 'google_drive_rename_file'),
	('google/drive', 'google_drive_move_file'),
	('google/drive', 'google_drive_trash_file'),
	('google/drive', 'google_drive_share_file'),
	('google/drive', 'google_drive_append_to_doc'),
	('google/drive', 'google_drive_replace_in_doc'),
	('google/drive', 'google_drive_append_rows'),
	('google/drive', 'google_drive_write_cells'),
	('cloudflare', 'cloudflare_change_zone_setting'),
	('cloudflare', 'cloudflare_purge_cache'),
	('cloudflare', 'cloudflare_create_dns_record'),
	('cloudflare', 'cloudflare_update_dns_record'),
	('cloudflare', 'cloudflare_delete_dns_record'),
	('cloudflare', 'cloudflare_create_redirect'),
	('cloudflare', 'cloudflare_update_redirect'),
	('cloudflare', 'cloudflare_delete_redirect'),
	('cloudflare', 'cloudflare_deploy_pages_branch'),
	('cloudflare', 'cloudflare_roll_back_pages'),
	('cloudflare', 'cloudflare_add_tunnel_route'),
	('cloudflare', 'cloudflare_change_tunnel_route'),
	('cloudflare', 'cloudflare_remove_tunnel_route'),
	('cloudflare', 'cloudflare_create_firewall_rule'),
	('cloudflare', 'cloudflare_update_firewall_rule'),
	('cloudflare', 'cloudflare_delete_firewall_rule'),
	('cloudflare', 'cloudflare_create_access_application'),
	('cloudflare', 'cloudflare_update_access_application'),
	('cloudflare', 'cloudflare_delete_access_application'),
	('cloudflare', 'cloudflare_create_access_policy'),
	('cloudflare', 'cloudflare_update_access_policy'),
	('cloudflare', 'cloudflare_delete_access_policy'),
	('cloudflare', 'cloudflare_extend_access_service_token'),
	('cloudflare', 'cloudflare_delete_access_service_token'),
	('cloudflare', 'cloudflare_create_email_address'),
	('cloudflare', 'cloudflare_delete_email_address'),
	('cloudflare', 'cloudflare_create_email_rule'),
	('cloudflare', 'cloudflare_update_email_rule'),
	('cloudflare', 'cloudflare_delete_email_rule'),
	('cloudflare', 'cloudflare_set_catch_all_email'),
	('discord', 'discord_send_message'),
	('discord', 'discord_reply_to_message'),
	('discord', 'discord_send_file'),
	('discord', 'discord_edit_message'),
	('discord', 'discord_delete_message'),
	('discord', 'discord_pin_message'),
	('discord', 'discord_unpin_message'),
	('discord', 'discord_create_thread'),
	('discord', 'discord_update_thread'),
	('discord', 'discord_create_channel'),
	('discord', 'discord_update_channel'),
	('vercel', 'vercel_redeploy'),
	('vercel', 'vercel_promote_deployment'),
	('vercel', 'vercel_roll_back'),
	('vercel', 'vercel_cancel_deployment'),
	('vercel', 'vercel_delete_deployment'),
	('vercel', 'vercel_create_project'),
	('vercel', 'vercel_update_project'),
	('vercel', 'vercel_pause_project'),
	('vercel', 'vercel_unpause_project'),
	('vercel', 'vercel_delete_project'),
	('vercel', 'vercel_set_env_var'),
	('vercel', 'vercel_delete_env_var'),
	('vercel', 'vercel_add_domain'),
	('vercel', 'vercel_verify_domain'),
	('vercel', 'vercel_remove_domain'),
	('assistant', 'assistant_activate_scene'),
	('assistant', 'assistant_set_state'),
	('assistant', 'assistant_control_switch'),
	('assistant', 'assistant_control_climate'),
	('assistant', 'assistant_run_script'),
	('assistant', 'assistant_call_service'),
	('assistant', 'assistant_trigger_automation'),
	('assistant', 'assistant_remove_todo_item'),
	('assistant', 'assistant_set_helper'),
	('assistant', 'assistant_switch_automation'),
	('assistant', 'assistant_create_calendar_event'),
	('assistant', 'assistant_send_notification'),
	('assistant', 'assistant_control_cover'),
	('assistant', 'assistant_control_lock'),
	('unifi', 'unifi_restart_device'),
	('unifi', 'unifi_power_cycle_port'),
	('unifi', 'unifi_create_firewall_policy'),
	('unifi', 'unifi_switch_firewall_policy'),
	('unifi', 'unifi_delete_firewall_policy'),
	('unifi', 'unifi_create_port_forward'),
	('unifi', 'unifi_update_port_forward'),
	('unifi', 'unifi_delete_port_forward'),
	('unifi', 'unifi_switch_wlan'),
	('unifi', 'unifi_change_wlan_password'),
	('unifi', 'unifi_create_dns_name'),
	('unifi', 'unifi_delete_dns_name'),
	('unifi', 'unifi_set_port_profile'),
	('unifi', 'unifi_set_port_power'),
	('unifi', 'unifi_update_device'),
	('unifi', 'unifi_block_client'),
	('unifi', 'unifi_unblock_client'),
	('unifi', 'unifi_reconnect_client'),
	('unifi', 'unifi_authorize_guest'),
	('unifi', 'unifi_end_guest_access'),
	('unifi', 'unifi_set_fixed_ip'),
	('unifi', 'unifi_remove_fixed_ip'),
	('unifi', 'unifi_rename_client'),
	('unifi', 'unifi_create_vouchers'),
	('unifi', 'unifi_delete_voucher'),
	('protect', 'protect_move_camera'),
	('protect', 'protect_set_infrared'),
	('protect', 'protect_set_spotlight'),
	('protect', 'protect_open_talkback'),
	('protect', 'protect_turn_on_light'),
	('protect', 'protect_turn_off_light'),
	('protect', 'protect_toggle_light'),
	('protect', 'protect_set_doorbell_message'),
	('protect', 'protect_set_chime_volume'),
	('protect', 'protect_arm_alarm'),
	('protect', 'protect_disarm_alarm'),
	('beszel', 'beszel_update_alert'),
	('beszel', 'beszel_delete_alert'),
	('beszel', 'beszel_create_quiet_hours'),
	('beszel', 'beszel_delete_quiet_hours'),
	('beszel', 'beszel_add_system'),
	('beszel', 'beszel_pause_system'),
	('beszel', 'beszel_delete_system'),
	('uptime-kuma', 'uptime-kuma_create_monitor'),
	('uptime-kuma', 'uptime-kuma_update_monitor'),
	('uptime-kuma', 'uptime-kuma_pause_monitor'),
	('uptime-kuma', 'uptime-kuma_delete_monitor'),
	('uptime-kuma', 'uptime-kuma_post_incident'),
	('uptime-kuma', 'uptime-kuma_remove_incident'),
	('uptime-kuma', 'uptime-kuma_create_maintenance'),
	('uptime-kuma', 'uptime-kuma_delete_maintenance')
), "columns" ("level", "reads", "writes") AS (VALUES
	('off', 'off', 'off'),
	('read', 'allow', 'off'),
	('ask', 'allow', 'ask'),
	('allow', 'allow', 'allow')
), "now" AS (
	-- Where the version before parts saved another level since, the lower one counts, as it did until now.
	SELECT "saved"."agent_id", "saved"."part", "saved"."level" AS "saved_level",
		CASE WHEN "older"."level" = "saved"."service_level" THEN "saved"."level"
		ELSE (ARRAY['off', 'read', 'ask', 'allow'])[least(
			coalesce(array_position(ARRAY['off', 'read', 'ask', 'allow'], "saved"."level"), 1),
			coalesce(array_position(ARRAY['off', 'read', 'ask', 'allow'], "older"."level"), 1)
		)] END AS "level"
	FROM "agent_part_levels" AS "saved" LEFT JOIN "agent_levels" AS "older"
	ON "older"."agent_id" = "saved"."agent_id" AND "older"."service" = split_part("saved"."part", '/', 1)
), "to_columns" AS (
	INSERT INTO "agent_columns" ("agent_id", "part", "reads", "writes", "level")
	SELECT "agent_id", "part", "reads", "writes", "saved_level"
	FROM "now" JOIN "columns" USING ("level")
), "to_tools" AS (
	INSERT INTO "agent_tools" ("agent_id", "tool", "setting")
	SELECT "agent_id", "tool", 'ask' FROM "now" JOIN "asked" USING ("part") WHERE "level" = 'allow'
)
UPDATE "presets" SET "permissions" = json_build_object(
	'columns', (
		SELECT coalesce(json_object_agg("key", json_build_object('reads', "reads", 'writes', "writes")), '{}')
		FROM json_each_text("presets"."levels") JOIN "columns" ON "columns"."level" = "value"
	),
	'tools', (
		SELECT coalesce(json_object_agg("tool", 'ask'), '{}')
		FROM json_each_text("presets"."levels") JOIN "asked" ON "asked"."part" = "key" WHERE "value" = 'allow'
	),
	'levels', "levels"
);
--> statement-breakpoint
-- A preset that's still as Agent Tools gave it gets what it gives now. With
-- another name, text or level it's the owner's, and stays as it was. Look only
-- is the same in both. The levels stay too, so a rollback brings back no more.
WITH "given" ("name", "about", "levels", "writes", "on_ask") AS (VALUES
	(
		'Standard', 'Most agents',
		'{"assistant": "allow", "beszel": "ask", "cloudflare": "ask", "discord": "ask", "github": "ask", "google/calendar": "ask", "linear": "allow", "sonos": "allow", "spotify": "ask", "unifi": "ask", "uptime-kuma": "ask", "vercel": "ask"}'::jsonb,
		'{"assistant": "allow", "beszel": "ask", "cloudflare": "ask", "discord": "ask", "github": "ask", "google/calendar": "ask", "linear": "allow", "sonos": "allow", "spotify": "allow", "unifi": "ask", "uptime-kuma": "ask", "vercel": "ask"}'::jsonb,
		ARRAY['assistant_control_lock', 'assistant_control_cover', 'assistant_call_service', 'assistant_run_script', 'assistant_trigger_automation', 'linear_delete_issue', 'linear_create_project_update', 'linear_delete_document']
	),
	(
		'Assistant', 'Mail, calendar, home',
		'{"assistant": "allow", "google/calendar": "ask", "google/drive": "ask", "google/gmail": "ask", "sonos": "allow"}',
		'{"assistant": "allow", "google/calendar": "ask", "google/drive": "ask", "google/gmail": "ask", "sonos": "allow", "spotify": "allow"}',
		ARRAY['assistant_control_lock', 'assistant_control_cover', 'assistant_call_service', 'assistant_run_script', 'assistant_trigger_automation']
	),
	(
		'Builder', 'Code and projects',
		'{"cloudflare": "ask", "github": "ask", "linear": "ask", "vercel": "ask"}',
		'{"cloudflare": "ask", "github": "allow", "linear": "allow", "vercel": "ask"}',
		ARRAY['github_write_file_to_default_branch', 'github_create_release', 'github_delete_branch', 'github_start_workflow', 'github_cancel_workflow', 'linear_delete_issue', 'linear_create_project_update', 'linear_delete_document']
	)
)
UPDATE "presets" SET "permissions" = json_build_object(
	'columns', (
		SELECT json_object_agg("part", json_build_object(
			'reads', CASE WHEN "writes" ->> "part" IS NULL THEN 'off' ELSE 'allow' END,
			'writes', coalesce("writes" ->> "part", 'off')
		))
		FROM json_object_keys("presets"."levels") AS "part"
	),
	'tools', (SELECT json_object_agg("tool", 'ask') FROM unnest("on_ask") AS "tool"),
	'levels', "presets"."levels"
)
FROM "given"
WHERE "presets"."name" = "given"."name" AND "presets"."about" = "given"."about" AND "given"."levels" = (
	SELECT jsonb_object_agg("key", "value") FROM json_each_text("presets"."levels") WHERE "value" <> 'off'
);
