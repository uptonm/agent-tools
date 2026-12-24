import {
  addBot,
  FAKE_BOT_TOKEN,
  FAKE_DISCORD_APP,
  FAKE_USER_TOKEN,
  GENERAL,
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
  /** One good call for each tool, by name. `confirm` is added where needed. */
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
      vercel_delete_env_var: { project: "shop", id: "env_db" },
      vercel_add_domain: { project: "shop", domain: "more.example.com" },
      vercel_verify_domain: { project: "shop", domain: "new.example.com" },
      vercel_remove_domain: { project: "shop", domain: "beta.example.com" },
    },
  },
  {
    service: "discord",
    connect: { app: FAKE_DISCORD_APP, approve: (page) => addBot(page) },
    secrets: [FAKE_BOT_TOKEN, FAKE_DISCORD_APP.clientSecret, FAKE_USER_TOKEN],
    privateText: ["privately"],
    calls: {
      discord_list_channels: {},
      discord_get_messages: { channelId: GENERAL, limit: 2 },
      discord_send_message: {
        channelId: GENERAL,
        text: "Hello @everyone, privately",
      },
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
