import { expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { spotify } from "@agent-tools/spotify";
import { FAKE_CLIENT_ID, FAKE_CLIENT_SECRET, spotifyId } from "./fake-spotify";

const context = (fields: Record<string, string> = {}): ToolContext => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      clientId: FAKE_CLIENT_ID,
      clientSecret: FAKE_CLIENT_SECRET,
      ...fields,
    }),
  },
});

function call(name: string, input: object = {}, fields = {}) {
  const tool = spotify.tools.find((each) => each.name === `spotify_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, context(fields)) as Promise<any>;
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
  const wrong = { clientSecret: "wrong" };
  await expect(call("search", { query: "radio" }, wrong)).rejects.toMatchObject(
    {
      code: "unauthorized",
      message: "Spotify rejected the client ID or secret.",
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

test("the status check signs in and searches", async () => {
  expect(await spotify.status(context())).toEqual({ access: "public catalog" });
  await expect(
    spotify.status(context({ clientId: "wrong" })),
  ).rejects.toMatchObject({ code: "unauthorized" });
});
