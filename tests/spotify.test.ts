import { expect, test } from "bun:test";
import type { OAuthSignIn, ToolContext } from "@agent-tools/internal";
import { spotify } from "@agent-tools/spotify";
import {
  approveSpotify,
  FAKE_ACCESS_TOKEN,
  FAKE_REFRESH_TOKEN,
  FAKE_SPOTIFY_APP,
  spotifyId,
} from "./fake-spotify";

const SIGNED_IN = { accessToken: FAKE_ACCESS_TOKEN };

const context = (saved: Record<string, string> = SIGNED_IN): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => saved },
});

function call(
  name: string,
  input: object = {},
  saved: Record<string, string> = SIGNED_IN,
) {
  const tool = spotify.tools.find((each) => each.name === `spotify_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, context(saved)) as Promise<any>;
}

const uriOf = (kind: string, name: string) =>
  `spotify:${kind}:${spotifyId(name)}`;

const titlesIn = (rows: { title: string }[]) => rows.map(({ title }) => title);

test("every tool only reads", () => {
  expect(spotify.tools).toHaveLength(8);
  for (const { effect } of spotify.tools) expect(effect).toBe("read");
});

test("search points every match at a playable track", async () => {
  const found = await call("search", { query: "radio", limit: 2 });
  expect(titlesIn(found.tracks)).toEqual(["RadioCover", "Radio1"]);
  expect(found.albums).toEqual([]);
  // Not the cover, which the search for the artist finds first.
  expect(found.artists).toEqual([
    {
      kind: "artist",
      id: spotifyId("Radio"),
      uri: uriOf("track", "Radio1"),
      name: "Radio",
      trackTitle: "Radio1",
    },
  ]);
  expect(found.playlists).toMatchObject([
    { id: spotifyId("RadioMix"), uri: uriOf("track", "Radio1"), owner: "Ada" },
  ]);
});

test("search keeps a match it can't point at a track, and says why", async () => {
  const editorial = { query: "RadioEditorial", type: "playlist" };
  const { playlists } = await call("search", editorial);
  expect(playlists[0]).toMatchObject({
    uri: uriOf("playlist", "RadioEditorial"),
    trackError: { code: "not_found" },
  });
  const empty = { query: "Album23", type: " Album " };
  const { albums } = await call("search", empty);
  expect(albums[0].uri).toBe(uriOf("album", "Album23"));
  expect(albums[0]).not.toHaveProperty("trackError");
});

test("search goes past the 10 that Spotify sends at once", async () => {
  const input = { query: "radio", type: "track", limit: 12 };
  const { tracks } = await call("search", input);
  expect(tracks).toHaveLength(12);
  expect(new Set(titlesIn(tracks)).size).toBe(12);
});

test("an id, a URI and a share link all find the same track", async () => {
  const id = spotifyId("Radio1");
  const expected = {
    kind: "track",
    id,
    uri: `spotify:track:${id}`,
    title: "Radio1",
    artist: "Radio",
    album: "Album1",
    releaseDate: "1997-05-21",
    durationMs: 200_000,
    explicit: false,
  };
  for (const track of [
    id,
    `spotify:track:${id}`,
    `https://open.spotify.com/intl-de/track/${id}?si=abc`,
  ]) {
    expect(await call("get_track", { track })).toEqual(expected);
  }
  // An album's link is not a track's.
  await expect(
    call("get_track", { track: `spotify:album:${id}` }),
  ).rejects.toMatchObject({ code: "invalid_input" });
});

test("get_album, get_artist and get_playlist", async () => {
  expect(await call("get_album", { album: spotifyId("Album1") })).toMatchObject(
    {
      uri: uriOf("album", "Album1"),
      artist: "Radio",
      totalTracks: 3,
      albumType: "album",
    },
  );
  expect(await call("get_artist", { artist: spotifyId("Radio") })).toEqual({
    kind: "artist",
    id: spotifyId("Radio"),
    uri: uriOf("artist", "Radio"),
    name: "Radio",
  });
  const playlist = spotifyId("RadioMix");
  expect(await call("get_playlist", { playlist })).toMatchObject({
    uri: uriOf("playlist", "RadioMix"),
    owner: "Ada",
    totalTracks: 5,
    public: true,
  });
});

test("list_album_tracks pages through an album", async () => {
  const album = spotifyId("Album1");
  const first = await call("list_album_tracks", { album, limit: 2 });
  expect(titlesIn(first.tracks)).toEqual(["Radio1", "Radio2"]);
  expect(first).toMatchObject({ total: 3, hasMore: true });
  const rest = await call("list_album_tracks", { album, offset: 2 });
  expect(titlesIn(rest.tracks)).toEqual(["Radio3"]);
  expect(rest.hasMore).toBe(false);
});

test("list_artist_albums goes past the 10 that Spotify sends at once", async () => {
  const artist = spotifyId("Radio");
  const all = await call("list_artist_albums", { artist, limit: 50 });
  expect(all).toMatchObject({ total: 23, hasMore: false });
  expect(new Set(titlesIn(all.albums)).size).toBe(23);
  const some = await call("list_artist_albums", {
    artist,
    limit: 12,
    offset: 5,
  });
  expect(titlesIn(some.albums).at(0)).toBe("Album6");
  expect(titlesIn(some.albums).at(-1)).toBe("Album17");
  expect(some.hasMore).toBe(true);
});

test("list_playlist_tracks leaves out what isn't a playable track", async () => {
  const playlist = spotifyId("RadioMix");
  const found = await call("list_playlist_tracks", { playlist });
  expect(titlesIn(found.tracks)).toEqual(["Radio1", "Radio2"]);
  expect(found).toMatchObject({ total: 5, hasMore: false });
});

test("a refusal says what's wrong", async () => {
  await expect(
    call("get_track", { track: spotifyId("Nope") }),
  ).rejects.toMatchObject({ code: "not_found" });
  const ended = { accessToken: "ended" };
  await expect(call("search", { query: "radio" }, ended)).rejects.toMatchObject(
    {
      code: "unauthorized",
      message: expect.stringContaining("Connect it again"),
    },
  );
  for (const input of [
    { query: "radio", type: "track,song" },
    { query: "radio", market: "USA" },
    { query: "" },
  ]) {
    await expect(call("search", input)).rejects.toMatchObject({
      code: "invalid_input",
    });
  }
});

test("the status check names the account", async () => {
  expect(await spotify.status(context())).toEqual({ account: "Ada" });
});

test("a client ID and secret saved before the Connect button still work", async () => {
  const old = context(FAKE_SPOTIFY_APP);
  expect(await spotify.status(old)).toEqual({ access: "public catalog" });
  const found = await call("search", { query: "radio" }, FAKE_SPOTIFY_APP);
  expect(found.artists).toMatchObject([{ trackTitle: "Radio1" }]);
  const wrong = { ...FAKE_SPOTIFY_APP, clientSecret: "wrong" };
  await expect(spotify.status(context(wrong))).rejects.toMatchObject({
    code: "unauthorized",
    message: "Spotify rejected the app's client ID or client secret.",
  });
  // What signing in adds.
  const playlist = { playlist: spotifyId("RadioMix") };
  await expect(
    call("list_playlist_tracks", playlist, FAKE_SPOTIFY_APP),
  ).rejects.toMatchObject({ code: "unauthorized" });
});

const connection = spotify.connection as OAuthSignIn;
const client = {
  app: FAKE_SPOTIFY_APP,
  settings: {},
  redirectUri: "https://tools.example.com/connectors/spotify/callback",
};

/** Goes to Spotify's page and approves there. Returns the code. */
function approve(): string {
  const ask = { state: "state", challenge: "challenge" };
  const page = connection.signInPage(client, ask);
  expect(page).not.toContain(FAKE_SPOTIFY_APP.clientSecret);
  return approveSpotify(new URL(page)).code ?? "";
}

test("signing in, refreshing and ending it", async () => {
  const code = approve();
  const answer = { code, issuer: undefined, verifier: "" };
  expect(await connection.exchange(client, answer)).toEqual({
    accessToken: FAKE_ACCESS_TOKEN,
    refreshToken: FAKE_REFRESH_TOKEN,
    expiresIn: 3600,
  });
  // Without a new refresh token, the hosted app keeps the one it has.
  expect(await connection.refresh(client, FAKE_REFRESH_TOKEN)).toEqual({
    accessToken: FAKE_ACCESS_TOKEN,
    refreshToken: undefined,
    expiresIn: 3600,
  });
  await connection.revoke(client, { accessToken: FAKE_ACCESS_TOKEN });

  const over = {
    code: "unauthorized",
    message: expect.stringContaining("Connect it again"),
  };
  await expect(connection.exchange(client, answer)).rejects.toMatchObject(over);
  await expect(connection.refresh(client, "old")).rejects.toMatchObject(over);
});

test("another service's answer is refused, and its code not sent on", async () => {
  const code = approve();
  const issuer = "https://accounts.spotify.com.example.com";
  await expect(
    connection.exchange(client, { code, issuer, verifier: "" }),
  ).rejects.toMatchObject({ code: "unauthorized" });
  await connection.exchange(client, {
    code,
    issuer: "https://accounts.spotify.com",
    verifier: "",
  });
});
