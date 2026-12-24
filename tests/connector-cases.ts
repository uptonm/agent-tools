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

/** Run by hosted-app.test.ts, through both the compiled CLI and MCP. */
export const CONNECTOR_CASES: ConnectorCase[] = [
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
    },
  },
];
