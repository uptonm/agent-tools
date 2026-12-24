const DESTRUCTIVE_STACK = "Destructive, because it rewrites commits.";

const AUTOMATIONS =
  "Destructive, because it can set off anything, such as unlocking a door.";
const DEVICE = "Destructive, because it replaces what the device was set to.";
const EXACT = "Takes only the id or the full name, never a part.";
const UNTIL_NOW = "Up to now. home got only the first day of a longer period.";

/**
 * Which tool covers each of home's commands. Add a line when you port one.
 * `note` says what the tool does differently on purpose.
 */
export const PORTED: Record<string, { tool: string; note?: string }> = {
  "github summary": {
    tool: "github_get_summary",
    note: 'Takes a username, because the App has no "me". Reruns of a check no longer count as failures.',
  },
  "github repos get": { tool: "github_get_repo" },
  "github prs list": {
    tool: "github_list_prs",
    note: "Like the other lists, also says whether there are more.",
  },
  "github prs get": { tool: "github_get_pr" },
  "github prs checks": { tool: "github_get_pr_checks" },
  "github prs diff": {
    tool: "github_get_pr_diff",
    note: "Names up to 3,000 changed files. home cut that list at 256 KB of names.",
  },
  "github runs list": { tool: "github_list_runs" },
  "github runs get": {
    tool: "github_get_run",
    note: "Lists up to 100 jobs, and says when there are more.",
  },
  "github issues list": { tool: "github_list_issues" },
  "github issues get": { tool: "github_get_issue" },
  "github releases list": {
    tool: "github_list_releases",
    note: "With the drafts where the App may write. The result says when they're left out.",
  },
  "github search code": {
    tool: "github_search_code",
    note: "Finds private code only in a repo you name, because GitHub leaves private repos out of an App's wider searches. The result says so.",
  },
  "assistant states list": { tool: "assistant_list_states" },
  "assistant states search": { tool: "assistant_search_states" },
  "assistant state get": {
    tool: "assistant_get_state",
    note: "Without --watch, because a tool call returns once.",
  },
  "assistant state set": { tool: "assistant_set_state", note: AUTOMATIONS },
  "assistant light": { tool: "assistant_control_light", note: DEVICE },
  "assistant switch": {
    tool: "assistant_control_switch",
    note: `${DEVICE} ${EXACT}`,
  },
  "assistant climate": {
    tool: "assistant_control_climate",
    note: `${DEVICE} Says so when only the mode was set.`,
  },
  "assistant scene": {
    tool: "assistant_activate_scene",
    note: `Destructive, because a scene can set anything, locks included. ${EXACT}`,
  },
  "assistant script": {
    tool: "assistant_run_script",
    note: `${AUTOMATIONS} ${EXACT}`,
  },
  "assistant service call": {
    tool: "assistant_call_service",
    note: `${AUTOMATIONS} Its data is never logged, since it can hold a door's code.`,
  },
  "assistant services list": { tool: "assistant_list_services" },
  "assistant events list": { tool: "assistant_list_events" },
  "assistant calendars list": {
    tool: "assistant_list_calendars",
    note: "An empty list when there's no calendar. home failed.",
  },
  "assistant calendars get": {
    tool: "assistant_list_calendar_events",
    note: "Refuses a time it can't read.",
  },
  "assistant template": { tool: "assistant_render_template" },
  "assistant camera snapshot": {
    tool: "assistant_get_camera_snapshot",
    note: "Returns the picture. home wrote a file, and so does the CLI. Asks for a smaller one above 3 MB.",
  },
  "assistant error-log": {
    tool: "assistant_get_error_log",
    note: "The last 200 lines unless told otherwise. home returned the whole file.",
  },
  "assistant config get": { tool: "assistant_get_config" },
  "assistant automation trigger": {
    tool: "assistant_trigger_automation",
    note: AUTOMATIONS,
  },
  "assistant history get": { tool: "assistant_get_history", note: UNTIL_NOW },
  "assistant logbook list": { tool: "assistant_list_logbook", note: UNTIL_NOW },
  "linear issues list": {
    tool: "linear_list_issues",
    note: "An unknown state or project is refused. home returned an empty list.",
  },
  "linear issues get": { tool: "linear_get_issue" },
  "linear issues search": { tool: "linear_search_issues" },
  "linear issues create": { tool: "linear_create_issue" },
  "linear issues update": {
    tool: "linear_update_issue",
    note: "Destructive, because it replaces text. MCP only calls a change safe if it just adds.",
  },
  "linear issues comment": { tool: "linear_comment_on_issue" },
  "linear projects list": { tool: "linear_list_projects" },
  "linear projects get": { tool: "linear_get_project" },
  "linear projects update": {
    tool: "linear_update_project",
    note: "Destructive, for the same reason as linear_update_issue.",
  },
  "linear cycles list": { tool: "linear_list_cycles" },
  "linear teams list": { tool: "linear_list_teams" },
  "linear my-work list": {
    tool: "linear_list_my_issues",
    note: 'home\'s order is `order: "actionable"`. The default stays most recently updated first.',
  },
  "linear summary": {
    tool: "linear_get_summary",
    note: "Issues closed as duplicates no longer count as blockers.",
  },
  "vercel projects list": { tool: "vercel_list_projects" },
  "vercel projects get": { tool: "vercel_get_project" },
  "vercel deployments list": {
    tool: "vercel_list_deployments",
    note: "Also knows Vercel's newer state, blocked.",
  },
  "vercel deployments get": { tool: "vercel_get_deployment" },
  "vercel deployments events": { tool: "vercel_list_deployment_events" },
  "vercel domains list": { tool: "vercel_list_domains" },
  "vercel domains get": {
    tool: "vercel_get_domain",
    note: "Vercel's docs no longer list nameservers and DNS records, so they're left out when missing. home showed empty lists.",
  },
  "discord list-channels": {
    tool: "discord_list_channels",
    note: "Only for the connected server, so `guildId` is gone. To use another one, connect it.",
  },
  "discord get-messages": {
    tool: "discord_get_messages",
    note: "Only in the connected server.",
  },
  "discord send-message": {
    tool: "discord_send_message",
    note: "Needs confirmation. @everyone, @here and roles notify nobody unless `allowMassMentions` is set.",
  },
  "spotify search": {
    tool: "spotify_search",
    note: "An artist's track comes from a search for their name, since Spotify removed top tracks. A failure to find one is `trackError`.",
  },
  "spotify track get": { tool: "spotify_get_track" },
  "spotify album get": { tool: "spotify_get_album" },
  "spotify artist get": {
    tool: "spotify_get_artist",
    note: "Spotify no longer sends personal apps an artist's genres, popularity and followers.",
  },
  "spotify playlist get": { tool: "spotify_get_playlist" },
  "spotify album tracks": { tool: "spotify_list_album_tracks" },
  "spotify artist albums": { tool: "spotify_list_artist_albums" },
  "spotify playlist tracks": {
    tool: "spotify_list_playlist_tracks",
    note: "Uses Spotify's new address for this. Podcast episodes are left out; home listed them as tracks.",
  },
  "graphite stack list": {
    tool: "graphite_list_branches",
    note: "Reads `gt state`, which prints JSON, so there's no limit of 25 branches and no `raw`. Always shows every trunk.",
  },
  "graphite stack get": { tool: "graphite_get_branch" },
  "graphite stack validate": {
    tool: "graphite_check_branch",
    note: "Lists only what's wrong.",
  },
  "graphite stack restack": {
    tool: "graphite_restack_stack",
    note: DESTRUCTIVE_STACK,
  },
  "graphite stack sync": {
    tool: "graphite_sync_stack",
    note: `${DESTRUCTIVE_STACK} Deleted branches are only named in \`output\`.`,
  },
  "graphite stack submit": {
    tool: "graphite_submit_stack",
    note: "Destructive, because it replaces the branches on GitHub. `--dry-run` is its own tool, graphite_preview_submit, which needs no confirmation.",
  },
  "graphite stack merge": {
    tool: "graphite_merge_stack",
    note: "Destructive, because a merge can't be taken back.",
  },
  "graphite branch parent": {
    tool: "graphite_get_branch",
    note: "One of its fields.",
  },
  "graphite branch children": {
    tool: "graphite_get_branch",
    note: "One of its fields.",
  },
  "graphite branch create": { tool: "graphite_create_branch" },
  "graphite branch track": {
    tool: "graphite_track_branch",
    note: "Destructive, because a branch that is tracked already moves to the new parent.",
  },
  "graphite repo trunk": {
    tool: "graphite_list_branches",
    note: "The branch with `isTrunk`.",
  },
  "tts synth": {
    tool: "tts_synthesize_speech",
    note: "A read, because all it makes is the file it returns. Saves speech.mp3 in the current folder, not a temporary one, unless `--out` says where. Speech can be about four minutes long.",
  },
  "gdrive files list": { tool: "google_drive_list_files" },
  "gdrive files get": {
    tool: "google_drive_get_file",
    note: "Takes an ID or an exact name. home also took part of a name.",
  },
  "gdrive files download": {
    tool: "google_drive_download_file",
    note: "Up to 3 MB. A larger file gets an error with its link. Only reads, because the CLI saves the file.",
  },
  "gdrive files export": {
    tool: "google_drive_export_file",
    note: "The same as google_drive_download_file.",
  },
  "gmail messages list": {
    tool: "google_gmail_list_messages",
    note: "`--details` was `--hydrate`, and takes up to 100 messages.",
  },
  "gmail messages get": {
    tool: "google_gmail_get_message",
    note: "Text comes decoded, in `text` instead of `data`.",
  },
  "gmail messages modify": {
    tool: "google_gmail_modify_messages",
    note: "`--trash` is a tool of its own, google_gmail_trash_messages, up to 200 at a time. The preview is google_gmail_count_messages. Refuses over 10,000 messages.",
  },
  "gmail messages untrash": {
    tool: "google_gmail_untrash_messages",
    note: "Up to 200 at a time. Destructive, because it changes messages.",
  },
  "gmail threads list": { tool: "google_gmail_list_threads" },
  "gmail threads get": {
    tool: "google_gmail_get_thread",
    note: "Text comes decoded, in `text` instead of `data`.",
  },
  "gmail labels list": { tool: "google_gmail_list_labels" },
  "gmail labels get": { tool: "google_gmail_get_label" },
  "gmail labels create": { tool: "google_gmail_create_label" },
  "gmail labels delete": {
    tool: "google_gmail_delete_label",
    note: "Destructive, because it can't be undone.",
  },
  "gmail drafts list": { tool: "google_gmail_list_drafts" },
  "gmail drafts get": {
    tool: "google_gmail_get_draft",
    note: "Text comes decoded, in `text` instead of `data`.",
  },
  "gmail filters list": {
    tool: "google_gmail_list_filters",
    note: "The list is called `filters`, not `filter`.",
  },
  "gmail filters create": {
    tool: "google_gmail_create_filter",
    note: "Destructive, because a filter can put new mail in the trash.",
  },
  "gmail filters delete": {
    tool: "google_gmail_delete_filter",
    note: "Destructive, because it can't be undone.",
  },
  "gmail profile": { tool: "google_gmail_get_profile" },
  "gcal calendars list": { tool: "google_calendar_list_calendars" },
  "gcal events list": {
    tool: "google_calendar_list_events",
    note: "A date means that day in the main calendar's time zone. home used the machine's.",
  },
  "gcal events get": { tool: "google_calendar_get_event" },
  "gcal agenda": { tool: "google_calendar_get_agenda" },
  "gcal freebusy": {
    tool: "google_calendar_get_free_busy",
    note: "A date means that day in the main calendar's time zone, too.",
  },
  "beszel systems list": { tool: "beszel_list_systems" },
  "beszel systems get": { tool: "beszel_get_system" },
  "beszel containers list": { tool: "beszel_list_containers" },
  "beszel containers get": { tool: "beszel_get_container" },
  "beszel metrics get": { tool: "beszel_get_metrics" },
  "beszel container-metrics get": { tool: "beszel_get_container_metrics" },
  "beszel smart get": { tool: "beszel_get_disk_health" },
  "beszel alerts list": { tool: "beszel_list_alerts" },
  "beszel overview": { tool: "beszel_get_overview" },
  "uptime-kuma pages get": {
    tool: "uptime-kuma_get_page",
    note: "Reads the public page whenever its name is known, even with a sign-in, which can't see the page's own settings.",
  },
  "uptime-kuma monitors list": {
    tool: "uptime-kuma_list_monitors",
    note: "Signs in when a username is saved, and reads the public status page otherwise. home had a setting for it. This goes for all of them.",
  },
  "uptime-kuma monitors get": { tool: "uptime-kuma_get_monitor" },
  "uptime-kuma heartbeats list": {
    tool: "uptime-kuma_list_checks",
    note: "since needs a time zone. home read a time without one as the server's own.",
  },
  "uptime-kuma certificates list": { tool: "uptime-kuma_list_certificates" },
  "uptime-kuma incidents list": {
    tool: "uptime-kuma_list_incidents",
    note: "With both a sign-in and a status page saved, this reads the page. home showed none when signed in.",
  },
  "uptime-kuma maintenances list": { tool: "uptime-kuma_list_maintenances" },
  "uptime-kuma summary": {
    tool: "uptime-kuma_get_summary",
    note: "A monitor in two groups counts once. home counted it twice.",
  },
  "unifi devices list": {
    tool: "unifi_list_devices",
    note: "Returns the main fields. `full` returns everything, as home did. home's `source` setting is gone: this always asks the Network API.",
  },
  "unifi devices get": {
    tool: "unifi_get_device",
    note: "A MAC address also works without colons.",
  },
  "unifi devices stats": { tool: "unifi_get_device_stats" },
  "unifi devices restart": {
    tool: "unifi_restart_device",
    note: "Needs the exact name, ID or MAC address.",
  },
  "unifi devices poe-cycle": {
    tool: "unifi_power_cycle_port",
    note: "Tries UniFi's official API by itself if the first way fails. home had `source` for that.",
  },
  "unifi clients list": {
    tool: "unifi_list_clients",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "unifi clients get": { tool: "unifi_get_client" },
  "unifi client": {
    tool: "unifi_block_client",
    note: "Three tools: also unifi_unblock_client and unifi_reconnect_client. Unblocking works now: home only looked among connected clients, and a blocked one isn't connected.",
  },
  "unifi clients authorize-guest": { tool: "unifi_authorize_guest" },
  "unifi vouchers list": { tool: "unifi_list_vouchers" },
  "unifi vouchers get": {
    tool: "unifi_get_voucher",
    note: "Works now. home expected an answer that UniFi doesn't send.",
  },
  "unifi vouchers create": {
    tool: "unifi_create_vouchers",
    note: "Unlimited use works now, and it needs confirming.",
  },
  "unifi vouchers delete": { tool: "unifi_delete_voucher" },
  "unifi site info": { tool: "unifi_get_site" },
  "unifi site health": { tool: "unifi_get_site_health" },
  "unifi networks list": { tool: "unifi_list_networks" },
  "unifi networks get": { tool: "unifi_get_network" },
  "unifi reservations list": { tool: "unifi_list_reservations" },
  "unifi reservations get": { tool: "unifi_get_reservation" },
  "unifi wlans list": {
    tool: "unifi_list_wlans",
    note: "Wi-Fi passwords are hidden.",
  },
  "unifi wlans get": {
    tool: "unifi_get_wlan",
    note: "Wi-Fi passwords are hidden.",
  },
  "unifi port-forwards list": { tool: "unifi_list_port_forwards" },
  "unifi port-forwards get": { tool: "unifi_get_port_forward" },
  "unifi firewall list": { tool: "unifi_list_firewall_rules" },
  "unifi firewall get": { tool: "unifi_get_firewall_rule" },
  "unifi firewall-groups list": { tool: "unifi_list_firewall_groups" },
  "unifi firewall-groups get": { tool: "unifi_get_firewall_group" },
  "unifi port-profiles list": { tool: "unifi_list_port_profiles" },
  "unifi port-profiles get": { tool: "unifi_get_port_profile" },
  "unifi wlan-groups list": { tool: "unifi_list_wlan_groups" },
  "unifi wlan-groups get": { tool: "unifi_get_wlan_group" },
  "unifi user-groups list": { tool: "unifi_list_user_groups" },
  "unifi user-groups get": { tool: "unifi_get_user_group" },
  "unifi radius-profiles list": {
    tool: "unifi_list_radius_profiles",
    note: "Shared secrets are hidden.",
  },
  "unifi radius-profiles get": {
    tool: "unifi_get_radius_profile",
    note: "Shared secrets are hidden.",
  },
  "unifi routes list": { tool: "unifi_list_routes" },
  "unifi routes get": { tool: "unifi_get_route" },
  "unifi dpi-apps list": { tool: "unifi_list_dpi_apps" },
  "unifi dpi-apps get": { tool: "unifi_get_dpi_app" },
  "unifi dpi-groups list": { tool: "unifi_list_dpi_groups" },
  "unifi dpi-groups get": { tool: "unifi_get_dpi_group" },
  "unifi radius-accounts list": {
    tool: "unifi_list_radius_accounts",
    note: "Passwords are hidden.",
  },
  "unifi radius-accounts get": {
    tool: "unifi_get_radius_account",
    note: "Passwords are hidden.",
  },
  "unifi dynamic-dns list": {
    tool: "unifi_list_dynamic_dns",
    note: "Passwords are hidden.",
  },
  "unifi settings list": { tool: "unifi_list_settings" },
  "unifi settings get": {
    tool: "unifi_get_settings",
    note: "Passwords, keys and tokens are hidden.",
  },
  "unifi clients all": {
    tool: "unifi_list_known_clients",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "unifi events list": { tool: "unifi_list_events" },
  "unifi alarms list": { tool: "unifi_list_alarms" },
  "unifi rogue-aps list": {
    tool: "unifi_list_rogue_aps",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "unifi guests list": { tool: "unifi_list_guests" },
  "unifi dpi-stats site": { tool: "unifi_get_site_dpi" },
  "unifi dpi-stats client": { tool: "unifi_get_client_dpi" },
  "unifi controller info": { tool: "unifi_get_controller" },
  "unifi health": { tool: "unifi_get_health" },
  "sonos players list": { tool: "sonos_list_players" },
  "sonos players get": {
    tool: "sonos_get_player",
    note: "Room names have to match exactly, in any case. home also took part of a name. This goes for all of them.",
  },
  "sonos groups list": { tool: "sonos_list_groups" },
  "sonos groups get": { tool: "sonos_get_group" },
  "sonos groups join": {
    tool: "sonos_join_group",
    note: "Destructive, because it replaces what the room was playing.",
  },
  "sonos groups leave": {
    tool: "sonos_leave_group",
    note: "Destructive, because the room stops playing what its group plays.",
  },
  "sonos groups party": {
    tool: "sonos_group_all_rooms",
    note: "Destructive, because it replaces what the other rooms play. Without a room it follows the only group that is playing, and is refused when there are several.",
  },
  "sonos groups ungroup": {
    tool: "sonos_ungroup_all_rooms",
    note: "Destructive, because the rooms that followed go quiet. It says which rooms failed. home left that out.",
  },
  "sonos now-playing": { tool: "sonos_get_now_playing" },
  "sonos play": {
    tool: "sonos_play",
    note: "Destructive, because it changes what the speaker does. home called it a write, like all the others here but the alarms.",
  },
  "sonos pause": {
    tool: "sonos_pause",
    note: "Destructive, because it changes what the speaker does.",
  },
  "sonos next": {
    tool: "sonos_play_next",
    note: "Destructive, because it changes what the speaker does.",
  },
  "sonos prev": {
    tool: "sonos_play_previous",
    note: "Destructive, because it changes what the speaker does.",
  },
  "sonos volume get": { tool: "sonos_get_volume" },
  "sonos volume set": {
    tool: "sonos_set_volume",
    note: "Destructive, because it replaces the old volume.",
  },
  "sonos mute": {
    tool: "sonos_set_mute",
    note: "Destructive, because it replaces the old setting. MCP only calls a change safe if it just adds.",
  },
  "sonos queue list": { tool: "sonos_list_queue", note: "Comes in pages." },
  "sonos queue clear": {
    tool: "sonos_clear_queue",
    note: "Destructive, because Sonos can't bring a queue back. home called it a write.",
  },
  "sonos queue add": {
    tool: "sonos_add_to_queue",
    note: "Destructive, because `play` changes what is on. `next` really adds it next. home's did so only while shuffling, and otherwise added it at the end.",
  },
  "sonos queue remove": {
    tool: "sonos_remove_from_queue",
    note: "Destructive, because it removes a track.",
  },
  "sonos queue save": { tool: "sonos_save_queue" },
  "sonos play-uri": {
    tool: "sonos_play_uri",
    note: "Destructive, because it replaces what is on. Albums and playlists go through the queue, which Sonos asks for.",
  },
  "sonos favorites list": { tool: "sonos_list_favorites" },
  "sonos favorites play": {
    tool: "sonos_play_favorite",
    note: "Destructive, because it replaces what is on. Shortcuts, which can't be played, are refused.",
  },
  "sonos play-mode get": { tool: "sonos_get_play_mode" },
  "sonos play-mode set": {
    tool: "sonos_set_play_mode",
    note: "Destructive, because it replaces the old mode.",
  },
  "sonos sleep-timer get": { tool: "sonos_get_sleep_timer" },
  "sonos sleep-timer set": {
    tool: "sonos_set_sleep_timer",
    note: "Destructive, because it replaces a running timer.",
  },
  "sonos eq get": { tool: "sonos_get_eq" },
  "sonos eq set": {
    tool: "sonos_set_eq",
    note: "Destructive, because it replaces the old sound settings.",
  },
  "sonos group-volume get": { tool: "sonos_get_group_volume" },
  "sonos group-volume set": {
    tool: "sonos_set_group_volume",
    note: "Destructive, because it replaces the old volume. Rooms keep their balance, as in the Sonos app.",
  },
  "sonos group-mute": {
    tool: "sonos_set_group_mute",
    note: "Destructive, because it replaces the old setting.",
  },
  "sonos seek": {
    tool: "sonos_seek",
    note: "Destructive, because it changes what the speaker does.",
  },
  "sonos playlists list": {
    tool: "sonos_list_playlists",
    note: "home always got an empty list here, because it misread the speaker's answer.",
  },
  "sonos playlists get": { tool: "sonos_get_playlist" },
  "sonos playlists play": {
    tool: "sonos_play_playlist",
    note: "Destructive, because it replaces the queue.",
  },
  "sonos library browse": {
    tool: "sonos_browse_library",
    note: "home always got an empty list here too.",
  },
  "sonos library search": {
    tool: "sonos_search_library",
    note: "home always got an empty list here too.",
  },
  "sonos music-services list": { tool: "sonos_list_music_services" },
  "sonos alarms list": { tool: "sonos_list_alarms" },
  "sonos alarms get": { tool: "sonos_get_alarm" },
  "sonos alarms enable": { tool: "sonos_enable_alarm" },
  "sonos alarms disable": { tool: "sonos_disable_alarm" },
  "sonos line-in": {
    tool: "sonos_play_line_in",
    note: "Destructive, because it replaces what is on.",
  },
  "sonos notify": {
    tool: "sonos_notify",
    note: "Destructive, because it interrupts what is on, even though that comes back. No `--delete-after`: whoever calls it deletes the file. Takes sounds of up to 3 MB and 25 seconds, because a call may take 40.",
  },
  "sonos spotify-accounts list": { tool: "sonos_list_spotify_accounts" },
  "protect cameras list": {
    tool: "protect_list_cameras",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect cameras get": {
    tool: "protect_get_camera",
    note: "Stream links are hidden.",
  },
  "protect lights list": {
    tool: "protect_list_lights",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect lights get": { tool: "protect_get_light" },
  "protect sensors list": {
    tool: "protect_list_sensors",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect sensors get": { tool: "protect_get_sensor" },
  "protect doorlocks list": {
    tool: "protect_list_doorlocks",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect doorlocks get": {
    tool: "protect_get_doorlock",
    note: "Tokens and credentials are hidden.",
  },
  "protect chimes list": {
    tool: "protect_list_chimes",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect chimes get": { tool: "protect_get_chime" },
  "protect viewers list": {
    tool: "protect_list_viewers",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect viewers get": { tool: "protect_get_viewer" },
  "protect bridges list": {
    tool: "protect_list_bridges",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect bridges get": { tool: "protect_get_bridge" },
  "protect liveviews list": {
    tool: "protect_list_liveviews",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect liveviews get": { tool: "protect_get_liveview" },
  "protect users list": {
    tool: "protect_list_users",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect users get": { tool: "protect_get_user" },
  "protect groups list": {
    tool: "protect_list_groups",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect groups get": { tool: "protect_get_group" },
  "protect ringtones list": {
    tool: "protect_list_ringtones",
    note: "Returns the main fields. `full` returns everything, as home did.",
  },
  "protect nvr info": {
    tool: "protect_get_nvr",
    note: "Passwords, keys and tokens are hidden.",
  },
  "protect events list": {
    tool: "protect_list_events",
    note: "A time it can't read is refused. home used the last hour instead.",
  },
  "protect events get": { tool: "protect_get_event" },
  "protect events recent": {
    tool: "protect_list_detections",
    note: "A time it can't read is refused, as in protect_list_events.",
  },
  "protect snapshot": {
    tool: "protect_take_snapshot",
    note: "Read, because it changes nothing in Protect. Returns the picture. home saved a file.",
  },
  "protect cameras ptz": {
    tool: "protect_move_camera",
    note: "Destructive, because it replaces where the camera points. Sends Protect's own move request. home tried guesses and could report success when nothing moved.",
  },
  "protect cameras led": {
    tool: "protect_set_infrared",
    note: "Destructive, because it replaces a setting. Two tools: also protect_set_spotlight. Turning infrared on or off now sends the values Protect knows.",
  },
  "protect cameras talkback": {
    tool: "protect_open_talkback",
    note: "Also needs confirming over MCP.",
  },
  "protect lights on": {
    tool: "protect_turn_on_light",
    note: "Destructive, because it replaces the light's state. Brightness is turned into Protect's levels, 1 to 6. home sent the percentage as it was.",
  },
  "protect lights off": {
    tool: "protect_turn_off_light",
    note: "Destructive, because it replaces the light's state.",
  },
  "protect lights toggle": {
    tool: "protect_toggle_light",
    note: "Destructive, because it replaces the light's state.",
  },
};

const REPLACED_BY_KEY_STORE =
  "It synced home's own settings between machines. Every machine now uses the settings saved on the Connectors page.";

const REMOVED_BY_SPOTIFY =
  "Spotify removed it for personal apps in February 2026. Only registered businesses still have it.";

/** The commands that won't get a tool, and why. */
export const NOT_PORTED: Record<string, string> = {
  "google logout":
    "Disconnect on the Connectors page does this, and ends the sign-in at Google too. Tools can't change saved keys.",
  "github notifications list":
    "GitHub only gives a person's inbox to that person's own classic token. The App has no inbox and can't ask for one.",
  "vercel config push": REPLACED_BY_KEY_STORE,
  "vercel config pull": REPLACED_BY_KEY_STORE,
  "vercel config diff": REPLACED_BY_KEY_STORE,
  "spotify artist top-tracks": REMOVED_BY_SPOTIFY,
  "spotify new-releases": REMOVED_BY_SPOTIFY,
  "spotify categories list": REMOVED_BY_SPOTIFY,
  "spotify categories get": REMOVED_BY_SPOTIFY,
};
