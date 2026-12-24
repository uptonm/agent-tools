/**
 * Stands in for Spotify: importing this answers its two hosts from memory. It
 * follows the OpenAPI description of the Personal tier, December 2026, so it
 * has none of the endpoints that tier lost and refuses the same limits. What
 * the player says when it refuses is from before, because it isn't in there.
 */
export const FAKE_SPOTIFY_APP = {
  clientId: "fake-client-id",
  clientSecret: "fake-client-secret",
};
/** The app's own token sees only the public catalog. */
const FAKE_APP_TOKEN = "fake-app-token";
export const FAKE_ACCESS_TOKEN = "fake-access-token";
/** From before Spotify was asked for more than reading private playlists. */
export const OLD_ACCESS_TOKEN = "fake-old-access-token";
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
  description: "",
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
  readonly reason: string | undefined;
  constructor(status: number, message: string, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

/** One that the user follows. Only its owner can change it. */
const followed = {
  ...playlist("Followed", 1),
  owner: { id: "ben", display_name: "Ben" },
};

/** What the user has and does. A test can look at it and change it. */
export const mine = startAgain();

function startAgain() {
  return {
    devices: [
      { ...device("phone", "Phone"), is_active: true, volume_percent: 40 },
      { ...device("kitchen", "Kitchen"), volume_percent: 20 },
      { ...device("tv", "TV"), is_restricted: true },
    ],
    isPlaying: true,
    playing: [`spotify:track:${spotifyId("Radio1")}`],
    queue: [`spotify:track:${spotifyId("Radio2")}`],
    /** In playlists that were made or changed here, by the playlist's ID. */
    contents: { [spotifyId("RadioMix")]: [] as string[] },
    playlists: [...playlists.slice(0, 1), followed],
    library: new Set([
      `spotify:track:${spotifyId("Radio3")}`,
      `spotify:artist:${spotifyId("Radio")}`,
    ]),
    hasPremium: true,
    /** Some devices refuse what's already so, such as a pause while it's paused. */
    isPicky: false,
    /** Spotify stops taking the app, in one of the ways that people have seen. */
    block: undefined as "forbidden" | "quota" | "app" | undefined,
  };
}

export const resetSpotify = () => void Object.assign(mine, startAgain());

function device(id: string, name: string) {
  return {
    id,
    name,
    type: "Speaker",
    is_active: false,
    is_restricted: false,
    is_private_session: false,
    supports_volume: true,
    volume_percent: 50,
  };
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

type Answer = (
  query: URLSearchParams,
  id: string | undefined,
  // biome-ignore lint/suspicious/noExplicitAny: whatever the tools send.
  body: any,
) => unknown;

/** Spotify answers a change with nothing. */
const NOTHING = undefined;

/** The device that's meant. Only an account with Premium may do more than look. */
function deviceFor(id: string | null) {
  if (!mine.hasPremium) {
    throw new Refusal(
      403,
      "Player command failed: Premium required",
      "PREMIUM_REQUIRED",
    );
  }
  const device = mine.devices.find((each) =>
    id ? each.id === id : each.is_active,
  );
  if (device) return device;
  if (id) throw new Refusal(404, "Device not found");
  throw new Refusal(
    404,
    "Player command failed: No active device found",
    "NO_ACTIVE_DEVICE",
  );
}

const restricted = () =>
  new Refusal(403, "Player command failed: Restriction violated", "UNKNOWN");

const itemOf = (uri = "") => find(tracks, uri.split(":")[2]);

function ownPlaylist(id: string | undefined) {
  const found = find(mine.playlists, id);
  if (found.owner.id !== "ada") {
    throw new Refusal(403, "You cannot change a playlist you don't own.");
  }
  mine.contents[found.id] ??= [];
  return { found, contents: mine.contents[found.id] as string[] };
}

/** The IDs of what the user saved of one kind. */
const savedOf = (kind: string) =>
  [...mine.library].flatMap((uri) => {
    const [, found, id] = uri.split(":");
    return found === kind && id ? [id] : [];
  });

function urisIn(query: URLSearchParams, kinds: string): string[] {
  const uris = (query.get("uris") ?? "").split(",").filter(Boolean);
  const form = new RegExp(`^spotify:(${kinds}):[A-Za-z0-9]{22}$`);
  if (
    uris.length === 0 ||
    uris.length > 40 ||
    !uris.every((uri) => form.test(uri))
  ) {
    throw new Refusal(400, "Invalid uris");
  }
  return uris;
}
const SAVABLE = "track|album|artist|episode|show|audiobook|user|playlist";

const PLAYER: Record<string, Answer> = {
  "GET me/player": () => {
    const [uri] = mine.playing;
    return uri
      ? {
          is_playing: mine.isPlaying,
          progress_ms: 1000,
          item: itemOf(uri),
          device: mine.devices.find(({ is_active }) => is_active),
          context: {
            type: "album",
            uri: `spotify:album:${spotifyId("Album1")}`,
          },
          shuffle_state: false,
          repeat_state: "off",
        }
      : NOTHING;
  },
  "GET me/player/devices": () => ({ devices: mine.devices }),
  "GET me/player/queue": () => ({
    currently_playing: mine.playing[0] ? itemOf(mine.playing[0]) : null,
    queue: mine.queue.map(itemOf),
  }),
  "PUT me/player/play": (query, _id, body) => {
    deviceFor(query.get("device_id"));
    if (body?.context_uri && body.uris) {
      throw new Refusal(400, "Can't have both context_uri and uris");
    }
    if (body?.context_uri?.startsWith("spotify:track:")) {
      throw new Refusal(400, "Unsupported context uri");
    }
    const isMore = body?.uris || body?.context_uri;
    if (mine.isPicky && !isMore && mine.isPlaying) throw restricted();
    mine.playing = body?.uris ?? (body?.context_uri ? [] : mine.playing);
    mine.isPlaying = true;
  },
  "PUT me/player/pause": (query) => {
    deviceFor(query.get("device_id"));
    if (mine.isPicky && !mine.isPlaying) throw restricted();
    mine.isPlaying = false;
  },
  "POST me/player/next": (query) => {
    deviceFor(query.get("device_id"));
    mine.playing = mine.queue.splice(0, 1);
  },
  "POST me/player/previous": (query) => {
    deviceFor(query.get("device_id"));
  },
  "PUT me/player/volume": (query) => {
    const percent = Number(query.get("volume_percent") ?? Number.NaN);
    if (!(percent >= 0 && percent <= 100)) {
      throw new Refusal(400, "Invalid volume");
    }
    deviceFor(query.get("device_id")).volume_percent = percent;
  },
  "POST me/player/queue": (query) => {
    deviceFor(query.get("device_id"));
    mine.queue.push(itemOf(query.get("uri") ?? "").uri);
  },
  "PUT me/player": (_query, _id, body) => {
    const target = deviceFor(body.device_ids[0]);
    for (const each of mine.devices) each.is_active = each === target;
  },
};

const OWN: Record<string, Answer> = {
  "GET me/playlists": (query) => page([null, ...mine.playlists], query, 50),
  "POST me/playlists": (_query, _id, body) => {
    const made = {
      ...playlist(`Made${mine.playlists.length}`, 0),
      name: body.name,
      description: body.description ?? "",
      // As Spotify has it, unless it's told otherwise.
      public: body.public ?? true,
    };
    mine.playlists.push(made);
    return made;
  },
  "PUT playlists/{id}": (_query, id, body) => {
    Object.assign(ownPlaylist(id).found, body);
  },
  "POST playlists/{id}/items": (_query, id, body) => {
    const { contents } = ownPlaylist(id);
    if (body.uris.length > 100) throw new Refusal(400, "Too many");
    contents.splice(body.position ?? contents.length, 0, ...body.uris);
    return { snapshot_id: "snapshot" };
  },
  "DELETE playlists/{id}/items": (_query, id, body) => {
    const { contents, found } = ownPlaylist(id);
    const gone = body.items.map(({ uri }: { uri: string }) => uri);
    mine.contents[found.id] = contents.filter((uri) => !gone.includes(uri));
    return { snapshot_id: "snapshot" };
  },
  "GET me/tracks": (query) =>
    page(
      [...mine.library]
        .filter((uri) => uri.startsWith("spotify:track:"))
        .map((uri) => ({
          added_at: "2026-12-01T10:00:00Z",
          track: itemOf(uri),
        })),
      query,
      50,
    ),
  "GET me/albums": (query) =>
    page(
      savedOf("album").map((id) => ({
        added_at: "2026-12-02T10:00:00Z",
        album: find(albums, id),
      })),
      query,
      50,
    ),
  "GET me/following": (query) => {
    if (query.get("type") !== "artist") throw new Refusal(400, "Invalid type");
    const all = savedOf("artist").map((id) => find([radio, cover], id));
    const after = query.get("after");
    const start = all.findIndex(({ id }) => id === after) + 1;
    const items = all.slice(start, start + Number(query.get("limit") ?? 20));
    const hasMore = start + items.length < all.length;
    const cursors = { after: hasMore ? items.at(-1)?.id : null };
    return { artists: { items, total: all.length, cursors } };
  },
  "GET me/library/contains": (query) =>
    urisIn(query, SAVABLE).map((uri) => mine.library.has(uri)),
  "PUT me/library": (query) => {
    for (const uri of urisIn(query, SAVABLE)) mine.library.add(uri);
  },
  "DELETE me/library": (query) => {
    for (const uri of urisIn(query, SAVABLE)) mine.library.delete(uri);
  },
};

const CATALOG_ROUTES: Record<string, Answer> = {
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
  "playlists/{id}": (_query, id) => find([...playlists, ...mine.playlists], id),
  "playlists/{id}/items": (query, id) => {
    if (find(playlists, id) !== playlists[0]) {
      throw new Refusal(404, "Resource not found");
    }
    return page(entries, query, 100);
  },
};

const ROUTES: Record<string, Answer> = {
  ...PLAYER,
  ...OWN,
  ...Object.fromEntries(
    Object.entries(CATALOG_ROUTES).map(([path, run]) => [`GET ${path}`, run]),
  ),
};

const refuse = (status: number, message: string, reason?: string) =>
  Response.json({ error: { status, message, reason } }, { status });

/** The permission that each of these needs, by Spotify's docs. `me` only needs a user. */
function permissionFor(route: string): string | undefined {
  const [method, path = ""] = route.split(" ");
  const isRead = method === "GET";
  if (path === "me") return "";
  if (path.startsWith("me/player")) {
    return `user-${isRead ? "read" : "modify"}-playback-state`;
  }
  if (path === "me/following") return "user-follow-read";
  if (/^me\/(tracks|albums|library)/.test(path)) {
    return `user-library-${isRead ? "read" : "modify"}`;
  }
  if (path === "me/playlists" || path.startsWith("playlists")) {
    if (!isRead) return "playlist-modify-private";
    return path === "playlists/{id}" ? undefined : "playlist-read-private";
  }
  return undefined;
}

/** Everything that the tools need. */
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
  if (request.headers.get("authorization") !== basic || mine.block === "app") {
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

/** What the user of a token allowed, or undefined for the app's own token. */
const ALLOWED: Record<string, string[] | undefined> = {
  [FAKE_ACCESS_TOKEN]: ["", ...SCOPES.split(" ")],
  [OLD_ACCESS_TOKEN]: ["", "playlist-read-private"],
  [FAKE_APP_TOKEN]: undefined,
};

/** What Spotify says to everything once it has blocked the app. */
function refusalOfAll(): Response | undefined {
  if (mine.block === "forbidden") return refuse(403, "Forbidden");
  if (mine.block !== "quota") return undefined;
  return refuse(429, "Too many requests", "QUOTA_EXCEEDED");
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
  if (!token || !(token in ALLOWED)) return refuse(401, "Invalid access token");
  const all = refusalOfAll();
  if (all) return all;
  const [what = "", id, list] = pathname.replace("/v1/", "").split("/");
  const path = what === "me" ? [what, id, list] : [what, id && "{id}", list];
  const route = `${request.method} ${path.filter(Boolean).join("/")}`;
  try {
    const answer = ROUTES[route];
    if (!answer) return refuse(403, "Forbidden");
    const permission = permissionFor(route);
    if (permission !== undefined && !ALLOWED[token]?.includes(permission)) {
      return refuse(403, "Insufficient client scope");
    }
    const text = await request.text();
    const body = text ? JSON.parse(text) : undefined;
    const result = answer(searchParams, id, body);
    return result === NOTHING
      ? new Response(null, { status: 204 })
      : Response.json(result);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return refuse(error.status, error.message, error.reason);
  }
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
