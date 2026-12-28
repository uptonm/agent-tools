import {
  addBot,
  FAKE_BOT_TOKEN,
  FAKE_DISCORD_APP,
  FAKE_USER_TOKEN,
  GENERAL,
  STEADY,
  STEADY_OWN,
  STEADY_PINNED,
  THREAD,
} from "./fake-discord";
import { COMMENT_ON_SPARE, STEADY_LABEL } from "./fake-linear-data";
import { approve, LINEAR_APP } from "./fake-linear-sign-in";
import {
  approveSpotify,
  FAKE_SPOTIFY_APP,
  FAKE_SPOTIFY_SECRETS,
  spotifyId,
} from "./fake-spotify";
import {
  FAKE_ENV_VALUE,
  FAKE_HOUR_TOKEN,
  FAKE_VERCEL_APP,
  installVercelWithState,
} from "./fake-vercel";

export interface ConnectorCase {
  service: string;
  /** What the user saves on the Connectors page. */
  fields?: Record<string, string>;
  /** What can only be entered once it's connected. */
  later?: Record<string, string>;
  /** For a service with a Connect button. */
  connect?: {
    /** This server's app there, if the service needs one. */
    app?: Record<string, string>;
    /** The user says yes on the service's page. Returns what it sends back. */
    approve(page: URL): Record<string, string>;
  };
  /** Must never come out of a tool, a page or the database. */
  secrets: string[];
  /** Must never reach the activity log. */
  privateText?: string[];
  /** One good call for each tool, by name. `confirm` is added where needed. A file is base64, and gets a path for the CLI. */
  calls: Record<string, Record<string, string | number | boolean>>;
}

/** This server's app at each of the services below. */
export const appsOfCases = (): Record<string, Record<string, string>> =>
  Object.fromEntries(
    CONNECTOR_CASES.flatMap(({ service, connect }) =>
      connect?.app ? [[service, connect.app]] : [],
    ),
  );

const song = (name: string) => `spotify:track:${spotifyId(name)}`;

/** Run by hosted-app.test.ts, through both the compiled CLI and MCP. */
export const CONNECTOR_CASES: ConnectorCase[] = [
  {
    service: "clerk",
    fields: { developmentKey: "sk_test_connectorSentinel" },
    secrets: ["sk_test_connectorSentinel", "privateSentinel", "+12025550123"],
    calls: {
      clerk_list_users: {},
      clerk_get_user: { id: "user_test" },
      clerk_list_sign_ins: {},
      clerk_get_sign_in: { id: "sia_test" },
      clerk_delete_test_user: { id: "user_test" },
    },
  },
  {
    service: "vercel",
    // Vercel may leave the state out: see service-apps.test.ts.
    connect: { app: FAKE_VERCEL_APP, approve: installVercelWithState },
    secrets: [FAKE_VERCEL_APP.clientSecret, FAKE_HOUR_TOKEN, FAKE_ENV_VALUE],
    calls: {
      vercel_list_projects: { limit: 3 },
      vercel_get_project: { project: "site" },
      vercel_list_deployments: { project: "site", state: "error" },
      vercel_get_deployment: { deployment: "https://site-2.vercel.app/" },
      vercel_list_deployment_events: { deployment: "dpl_site2", limit: 2 },
      vercel_list_domains: { project: "site" },
      vercel_get_domain: { domain: "www.example.com" },
      vercel_redeploy: { deployment: "dpl_preview", forProduction: true },
      vercel_promote_deployment: { deployment: "dpl_before" },
      vercel_roll_back: { deployment: "dpl_before" },
      vercel_cancel_deployment: { deployment: "dpl_building" },
      vercel_delete_deployment: { deployment: "dpl_before" },
      vercel_create_project: { name: "blog", repo: "example/blog" },
      vercel_update_project: { project: "shop", buildCommand: "make site" },
      vercel_pause_project: { project: "shop" },
      vercel_unpause_project: { project: "closed" },
      vercel_delete_project: { project: "shop" },
      vercel_list_env_vars: { project: "shop" },
      vercel_set_env_var: {
        project: "shop",
        name: "API_KEY",
        value: "a-value-that-nobody-sees-again",
        environments: "production,preview",
      },
      vercel_delete_env_var: { project: "shop", id: "env_key" },
      vercel_add_domain: { project: "shop", domain: "more.example.com" },
      vercel_verify_domain: { project: "shop", domain: "new.example.com" },
      vercel_remove_domain: { project: "shop", domain: "beta.example.com" },
    },
  },
  {
    service: "discord",
    connect: { app: FAKE_DISCORD_APP, approve: (page) => addBot(page) },
    secrets: [FAKE_BOT_TOKEN, FAKE_DISCORD_APP.clientSecret, FAKE_USER_TOKEN],
    privateText: ["privately", btoa("A plan, only for us")],
    calls: {
      discord_list_channels: {},
      discord_list_threads: { channelId: GENERAL, archived: true },
      discord_get_messages: { channelId: THREAD, limit: 2 },
      discord_list_pins: { channelId: THREAD },
      discord_list_emojis: {},
      discord_send_message: {
        channelId: GENERAL,
        text: "Hello @everyone, privately",
      },
      discord_reply_to_message: {
        channelId: THREAD,
        replyTo: STEADY,
        text: "Yes, privately",
      },
      discord_send_file: {
        channelId: GENERAL,
        file: btoa("A plan, only for us"),
        fileName: "plan.txt",
        text: "With this, privately",
      },
      discord_edit_message: {
        channelId: THREAD,
        messageId: STEADY_OWN,
        text: "Changed, privately",
      },
      discord_delete_message: { channelId: THREAD, messageId: STEADY_OWN },
      discord_add_reaction: {
        channelId: THREAD,
        messageId: STEADY,
        emoji: "👍",
      },
      discord_remove_reaction: {
        channelId: THREAD,
        messageId: STEADY,
        emoji: "party:500000000000000009",
      },
      discord_pin_message: { channelId: THREAD, messageId: STEADY },
      discord_unpin_message: { channelId: THREAD, messageId: STEADY_PINNED },
      discord_create_thread: { channelId: GENERAL, name: "Dinner" },
      discord_update_thread: { threadId: THREAD, name: "Bigger plans" },
      discord_create_channel: { name: "news", category: "a category" },
      discord_update_channel: { channelId: GENERAL, topic: "Everything" },
    },
  },
  {
    service: "linear",
    connect: {
      app: LINEAR_APP,
      approve: (page) => Object.fromEntries(approve(page).searchParams),
    },
    secrets: [LINEAR_APP.clientSecret, "lin_oauth_", "lin_refresh_"],
    privateText: ["privately"],
    // Only what no other test looks at is changed.
    calls: {
      linear_get_summary: { team: "ENG" },
      linear_list_my_issues: { limit: 2 },
      linear_list_issues: { team: "OPS", updatedSince: "2025-01-01" },
      linear_search_issues: { query: "keys", team: "OPS" },
      linear_get_issue: { issue: "ENG-12" },
      linear_create_issue: {
        title: "A test",
        team: "OPX",
        description: "Only for us, privately",
        labels: "bug",
      },
      linear_update_issue: {
        issue: "ENG-32",
        description: "Changed, privately",
        priority: "high",
        clear: "estimate",
      },
      linear_archive_issue: { issue: "ENG-32" },
      linear_restore_issue: { issue: "ENG-32" },
      linear_link_issues: {
        issue: "ENG-32",
        relation: "blocks",
        relatedIssue: "ENG-33",
      },
      linear_unlink_issues: { issue: "ENG-41", relatedIssue: "ENG-42" },
      linear_attach_link: {
        issue: "ENG-32",
        url: "https://example.com/plan",
        title: "The plan",
      },
      linear_list_comments: { issue: "ENG-31" },
      linear_list_issue_history: { issue: "ENG-31" },
      linear_comment_on_issue: { issue: "ENG-32", body: "Done, privately" },
      linear_update_comment: {
        comment: COMMENT_ON_SPARE,
        body: "Better, privately",
      },
      linear_delete_issue: { issue: "ENG-33" },
      linear_list_projects: {},
      linear_get_project: { project: "Launch" },
      linear_create_project: { name: "A plan", team: "OPS" },
      linear_update_project: {
        project: "Archive",
        overview: "All of it, privately",
      },
      linear_list_project_updates: { project: "Launch" },
      linear_create_project_update: {
        project: "Archive",
        body: "On its way, privately",
        health: "onTrack",
      },
      linear_list_documents: { query: "Runbook" },
      linear_get_document: { document: "Runbook" },
      linear_create_document: {
        title: "A page",
        content: "What we know, privately",
        project: "Archive",
      },
      linear_update_document: {
        document: "Steady",
        content: "Second, act, privately",
      },
      linear_delete_document: { document: "Steady" },
      linear_list_cycles: { team: "ENG" },
      linear_list_teams: {},
      linear_list_states: { team: "ENG" },
      linear_list_labels: { team: "ENG" },
      linear_create_label: { name: STEADY_LABEL, team: "ENG" },
      linear_list_people: {},
    },
  },
  {
    service: "spotify",
    connect: { app: FAKE_SPOTIFY_APP, approve: approveSpotify },
    secrets: FAKE_SPOTIFY_SECRETS,
    calls: {
      spotify_search: { query: "radio", type: "track,artist", limit: 2 },
      spotify_get_track: {
        track: `https://open.spotify.com/track/${spotifyId("Radio1")}?si=abc`,
      },
      spotify_get_album: { album: spotifyId("Album1") },
      spotify_get_artist: { artist: spotifyId("Radio") },
      spotify_get_playlist: { playlist: spotifyId("RadioMix") },
      spotify_list_album_tracks: { album: spotifyId("Album1"), offset: 1 },
      spotify_list_artist_albums: { artist: spotifyId("Radio"), limit: 12 },
      spotify_list_playlist_tracks: { playlist: spotifyId("RadioMix") },
      spotify_get_playback: {},
      spotify_list_devices: {},
      spotify_get_queue: {},
      spotify_list_my_playlists: { limit: 10 },
      spotify_list_liked_songs: {},
      spotify_list_saved_albums: {},
      spotify_list_followed_artists: {},
      spotify_play: { items: song("Radio1"), device: "Kitchen" },
      spotify_pause: {},
      spotify_skip_next: {},
      spotify_skip_previous: {},
      spotify_set_volume: { percent: 30 },
      spotify_add_to_queue: { track: song("Radio2") },
      spotify_move_playback: { device: "Phone" },
      spotify_create_playlist: { name: "Trip", description: "For the car" },
      spotify_update_playlist: { playlist: spotifyId("RadioMix"), name: "Mix" },
      spotify_add_to_playlist: {
        playlist: spotifyId("RadioMix"),
        tracks: `${song("Radio1")},${song("Radio2")}`,
        position: 0,
      },
      spotify_remove_from_playlist: {
        playlist: spotifyId("RadioMix"),
        tracks: song("Radio1"),
      },
      spotify_save: { items: `spotify:artist:${spotifyId("Radio")}` },
      spotify_unsave: { items: song("Radio3") },
    },
  },
];
