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

const song = (name: string) => `spotify:track:${spotifyId(name)}`;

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
