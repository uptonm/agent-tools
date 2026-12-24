/**
 * Stands in for Spotify: importing this answers its two hosts from memory. It
 * follows the OpenAPI description of the Personal tier, December 2026, so it
 * has none of the endpoints that tier lost and refuses the same limits.
 */
export const FAKE_SPOTIFY_APP = {
  clientId: "fake-client-id",
  clientSecret: "fake-client-secret",
};
/** The app's own token sees only the public catalog. */
const FAKE_APP_TOKEN = "fake-app-token";
export const FAKE_ACCESS_TOKEN = "fake-access-token";
export const FAKE_REFRESH_TOKEN = "fake-refresh-token";
export const FAKE_SPOTIFY_SECRETS = [
  FAKE_SPOTIFY_APP.clientSecret,
  FAKE_APP_TOKEN,
  FAKE_ACCESS_TOKEN,
  FAKE_REFRESH_TOKEN,
];

/** Spotify's ids are 22 letters and digits. */
export const spotifyId = (name: string) => name.padEnd(22, "0");

const artist = (name: string) => ({
  id: spotifyId(name),
  type: "artist",
  name,
  images: [],
});
const radio = artist("Radio");
const cover = artist("Cover");

const album = (name: string, by: typeof radio, total: number) => ({
  id: spotifyId(name),
  type: "album",
  name,
  artists: [by],
  release_date: "1997-05-21",
  total_tracks: total,
  album_type: "album",
});
/** The artist has 23 albums. The last is empty. */
const albums = Array.from({ length: 23 }, (_, index) =>
  album(`Album${index + 1}`, radio, index === 22 ? 0 : 3),
);

const track = (name: string, by: typeof radio) => ({
  id: spotifyId(name),
  uri: `spotify:track:${spotifyId(name)}`,
  type: "track",
  name,
  artists: [by],
  album: albums[0],
  duration_ms: 200_000,
  explicit: false,
  is_local: false,
});
/** A cover comes first, so the artist's own track isn't the first match. */
const tracks = [
  track("RadioCover", cover),
  ...Array.from({ length: 12 }, (_, index) =>
    track(`Radio${index + 1}`, radio),
  ),
];

const entries = [
  { item: tracks[1] },
  { item: { id: spotifyId("Podcast"), type: "episode", name: "Podcast" } },
  { item: { id: null, type: "track", name: "Local file", is_local: true } },
  { item: null },
  { item: tracks[2] },
];

const playlist = (name: string, total: number) => ({
  id: spotifyId(name),
  type: "playlist",
  name,
  owner: { id: "ada", display_name: "Ada" },
  public: true,
  items: { href: "https://api.spotify.com/v1/playlists/x/items", total },
});
/** Spotify finds the editorial one, but won't say what's on it. */
const playlists = [
  playlist("RadioMix", entries.length),
  playlist("RadioEditorial", 50),
];

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const find = <Item extends { id: string }>(items: Item[], id = ""): Item => {
  const item = items.find((each) => each.id === id);
  if (!item) throw new Refusal(404, "Resource not found");
  return item;
};

function page(items: unknown[], query: URLSearchParams, most: number) {
  const limit = Number(query.get("limit") ?? 5);
  const offset = Number(query.get("offset") ?? 0);
  if (limit < 1 || limit > most) throw new Refusal(400, "Invalid limit");
  return {
    items: items.slice(offset, offset + limit),
    limit,
    offset,
    total: items.length,
  };
}

/** Spotify puts a gap in the list for a playlist it won't show. */
const CATALOG = {
  track: tracks,
  album: albums,
  artist: [radio, cover],
  playlist: [null, ...playlists],
};

function search(query: URLSearchParams) {
  const q = (query.get("q") ?? "").toLowerCase();
  const by = q.match(/^artist:"(.*)"$/)?.[1];
  const matches = (item: { name: string } | null) =>
    item === null || by !== undefined || item.name.toLowerCase().includes(q);
  const types = (query.get("type") ?? "").split(",");
  return Object.fromEntries(
    Object.entries(CATALOG)
      .filter(([type]) => types.includes(type))
      .map(([type, items]) => [
        `${type}s`,
        page(items.filter(matches), query, 10),
      ]),
  );
}

type Answer = (query: URLSearchParams, id?: string) => unknown;

const ROUTES: Record<string, Answer> = {
  me: () => ({ id: "ada", display_name: "Ada", type: "user" }),
  search,
  "tracks/{id}": (_query, id) => find(tracks, id),
  "albums/{id}": (_query, id) => find(albums, id),
  "albums/{id}/tracks": (query, id) => {
    const { total_tracks } = find(albums, id);
    const own = tracks.slice(1, 1 + total_tracks);
    return page(
      own.map(({ album: _, ...rest }) => rest),
      query,
      50,
    );
  },
  "artists/{id}": (_query, id) => find([radio, cover], id),
  "artists/{id}/albums": (query, id) =>
    page(id === radio.id ? albums : [], query, 10),
  "playlists/{id}": (_query, id) => find(playlists, id),
  "playlists/{id}/items": (query, id) => {
    if (find(playlists, id) !== playlists[0]) {
      throw new Refusal(404, "Resource not found");
    }
    return page(entries, query, 100);
  },
};

const refuse = (status: number, message: string) =>
  Response.json({ error: { status, message } }, { status });

/** What Spotify's docs list a permission for, or a user. */
const ONLY_USERS = ["me", "playlists/{id}/items"];

/** Everything that the tools need, with those that come later. */
const SCOPES = [
  "playlist-read-private playlist-read-collaborative",
  "playlist-modify-private playlist-modify-public",
  "user-library-read user-library-modify",
  "user-follow-read user-follow-modify",
  "user-read-playback-state user-modify-playback-state",
].join(" ");

/**
 * The user approves access on Spotify's page. Returns what Spotify then sends
 * back. The code says what it's for, because the page is opened in another
 * process than the one that takes the code.
 */
export function approveSpotify(page: URL): Record<string, string> {
  const { client_id, redirect_uri, response_type, scope, state } =
    Object.fromEntries(page.searchParams);
  if (
    page.origin + page.pathname !== "https://accounts.spotify.com/authorize" ||
    client_id !== FAKE_SPOTIFY_APP.clientId ||
    response_type !== "code" ||
    scope !== SCOPES
  ) {
    throw new Error("Spotify doesn't know what this page is for.");
  }
  const nonce = crypto.randomUUID();
  const code = btoa(JSON.stringify({ redirect_uri, nonce }));
  return { code, state: state ?? "" };
}

const usedCodes = new Set<string>();

function isGoodCode(form: URLSearchParams): boolean {
  const code = form.get("code") ?? "";
  if (usedCodes.has(code)) return false;
  usedCodes.add(code);
  try {
    return JSON.parse(atob(code)).redirect_uri === form.get("redirect_uri");
  } catch {
    return false;
  }
}

/** Spotify's sign-in. Both its addresses want the app's ID and secret. */
function signIn(pathname: string, request: Request, form: URLSearchParams) {
  const { clientId, clientSecret } = FAKE_SPOTIFY_APP;
  const no = (error: string) => Response.json({ error }, { status: 400 });
  const basic = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
  if (request.headers.get("authorization") !== basic) {
    return no("invalid_client");
  }
  // It says nothing about a token it doesn't know: RFC 7009.
  if (pathname === "/oauth2/revoke/v1") return new Response();
  if (pathname !== "/api/token") return new Response("", { status: 404 });

  const token = { token_type: "Bearer", expires_in: 3600 };
  switch (form.get("grant_type")) {
    case "client_credentials":
      return Response.json({ ...token, access_token: FAKE_APP_TOKEN });
    case "authorization_code":
      if (!isGoodCode(form)) return no("invalid_grant");
      return Response.json({
        ...token,
        access_token: FAKE_ACCESS_TOKEN,
        refresh_token: FAKE_REFRESH_TOKEN,
      });
    case "refresh_token":
      if (form.get("refresh_token") !== FAKE_REFRESH_TOKEN) {
        return no("invalid_grant");
      }
      // Spotify doesn't always send a new refresh token.
      return Response.json({ ...token, access_token: FAKE_ACCESS_TOKEN });
    default:
      return no("unsupported_grant_type");
  }
}

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const { host, pathname, searchParams } = new URL(request.url);
  if (host === "accounts.spotify.com") {
    const form = new URLSearchParams(await request.text());
    return signIn(pathname, request, form);
  }
  if (host !== "api.spotify.com") return realFetch(input, init);
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (token !== FAKE_ACCESS_TOKEN && token !== FAKE_APP_TOKEN) {
    return refuse(401, "Invalid access token");
  }
  const [what, id, list] = pathname.replace("/v1/", "").split("/");
  const route = [what, id && "{id}", list].filter(Boolean).join("/");
  try {
    const answer = ROUTES[route];
    if (!answer) return refuse(403, "Forbidden");
    if (token === FAKE_APP_TOKEN && ONLY_USERS.includes(route)) {
      return refuse(403, "Insufficient client scope");
    }
    return Response.json(answer(searchParams, id));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return refuse(error.status, error.message);
  }
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
