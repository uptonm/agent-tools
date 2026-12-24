import { beforeEach, expect, test } from "bun:test";
import {
  AppBlocked,
  AppRefused,
  type OAuthSignIn,
  type ToolContext,
} from "@agent-tools/internal";
import { spotify } from "@agent-tools/spotify";
import {
  FAKE_ACCESS_TOKEN,
  FAKE_REFRESH_TOKEN,
  FAKE_SPOTIFY_APP,
  mine,
  OLD_ACCESS_TOKEN,
  resetSpotify,
  spotifyId,
} from "./fake-spotify";

/** What the user has and does on Spotify: the player, their playlists and what they saved. */

const contextWith = (accessToken: string): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ accessToken }) },
});
const now = contextWith(FAKE_ACCESS_TOKEN);

function find(name: string) {
  const tool = spotify.tools.find((each) => each.name === `spotify_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool;
}

const call = (name: string, input: object = {}, context = now) =>
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  find(name).run(input, context) as Promise<any>;

const change = (name: string, input: object = {}, context = now) =>
  call(name, { ...input, confirm: true }, context);

const previewOf = async (name: string, input: object) =>
  (await find(name).describe?.(input, now))?.preview;

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

const uriOf = (kind: string, name: string) =>
  `spotify:${kind}:${spotifyId(name)}`;
const [ONE, TWO, THREE] = ["Radio1", "Radio2", "Radio3"].map((name) =>
  uriOf("track", name),
) as [string, string, string];
const MIX = spotifyId("RadioMix");

beforeEach(resetSpotify);

const CHANGING = spotify.tools.filter(({ effect }) => effect !== "read");

test("15 tools look and 13 change something, and what takes away or is public always asks", () => {
  expect(spotify.tools).toHaveLength(28);
  expect(CHANGING).toHaveLength(13);
  expect(
    CHANGING.filter(({ alwaysAsks }) => alwaysAsks).map(({ name }) => name),
  ).toEqual([
    "spotify_update_playlist",
    "spotify_add_to_playlist",
    "spotify_remove_from_playlist",
    "spotify_unsave",
  ]);
});

test("nothing changes without confirm", async () => {
  const before = JSON.stringify(mine);
  for (const [name, input] of [
    ["pause", {}],
    ["play", { items: ONE }],
    ["create_playlist", { name: "Mine" }],
    ["unsave", { items: THREE }],
  ] as const) {
    expect((await errorOf(call(name, input))).code).toBe(
      "confirmation_required",
    );
  }
  expect(JSON.stringify(mine)).toBe(before);
});

test("what's playing, where, and what comes next", async () => {
  expect(await call("get_playback")).toMatchObject({
    isPlaying: true,
    item: { title: "Radio1", artist: "Radio" },
    device: { name: "Phone", volume: 40 },
    from: uriOf("album", "Album1"),
  });
  expect(await call("get_queue")).toMatchObject({
    playing: { title: "Radio1" },
    next: [{ title: "Radio2" }],
  });
  const { devices } = await call("list_devices");
  expect(devices).toMatchObject([
    { name: "Phone", isActive: true, canBeControlled: true },
    { name: "Kitchen", isActive: false },
    { name: "TV", canBeControlled: false },
  ]);

  // Spotify answers with nothing at all.
  mine.playing = [];
  expect(await call("get_playback")).toMatchObject({
    isPlaying: false,
    item: null,
    device: null,
  });
});

test("my playlists and Liked Songs come in pages", async () => {
  const found = await call("list_my_playlists");
  expect(found.playlists).toMatchObject([
    { title: "RadioMix", owner: "Ada" },
    { title: "Followed", owner: "Ben" },
  ]);
  mine.library.add(ONE);
  expect(await call("list_liked_songs", { limit: 1 })).toMatchObject({
    tracks: [{ title: "Radio3", likedAt: "2026-12-01T10:00:00Z" }],
    total: 2,
    hasMore: true,
  });
});

test("play takes tracks, or one album, artist or playlist, and says which", async () => {
  const link = `https://open.spotify.com/track/${spotifyId("Radio1")}?si=abc`;
  const input = { items: `${link}, ${TWO}`, device: "kitchen" };
  expect(find("play").actionOf?.(input)).toBe(
    `play ${ONE}, ${TWO} on Spotify on kitchen`,
  );
  expect(await previewOf("play", input)).toBe(
    "It plays:\n- Radio1 by Radio\n- Radio2 by Radio",
  );
  await change("play", input);
  expect(mine.playing).toEqual([ONE, TWO]);

  const album = { items: uriOf("album", "Album2") };
  expect(await previewOf("play", album)).toBe(
    "It plays:\n- the album Album2 by Radio",
  );
  await change("play", album);
  expect(mine.playing).toEqual([]);

  for (const [items, message] of [
    [`${ONE},${uriOf("album", "Album2")}`, "Several can only be tracks"],
    ["Radio1", "Must be tracks, or an album"],
    [Array(51).fill(ONE).join(), "Too big"],
  ] as const) {
    const refused = await errorOf(change("play", { items }));
    expect(refused.code).toBe("invalid_input");
    expect(refused.message).toContain(message);
  }
});

test("pause and play go on where it stopped", async () => {
  mine.isPicky = true;
  await change("pause");
  expect(mine.isPlaying).toBe(false);
  expect(await errorOf(change("pause"))).toMatchObject({
    code: "not_allowed",
    message: expect.stringContaining("already paused"),
  });
  expect(await previewOf("play", {})).toBe("It goes on with what was paused.");
  await change("play");
  expect(mine).toMatchObject({ isPlaying: true, playing: [ONE] });
});

test("skip, queue, volume and another device", async () => {
  expect(await previewOf("add_to_queue", { track: THREE })).toBe(
    "It plays next: Radio3 by Radio",
  );
  await change("add_to_queue", { track: THREE });
  expect(mine.queue).toEqual([TWO, THREE]);
  await change("skip_next");
  expect(mine.playing).toEqual([TWO]);
  expect(await change("skip_previous")).toEqual({ skipped: "previous" });
  await change("set_volume", { percent: 0, device: "Kitchen" });
  expect(mine.devices[1]?.volume_percent).toBe(0);
  expect(mine.devices[0]?.volume_percent).toBe(40);
  await change("move_playback", { device: "Kitchen" });
  expect(mine.devices.map(({ is_active }) => is_active)).toEqual([
    false,
    true,
    false,
  ]);
});

test("a device is only taken by its exact name or ID", async () => {
  const move = (device: string) => errorOf(change("move_playback", { device }));
  expect(await move("Kit")).toEqual({
    code: "not_found",
    message:
      "Spotify isn't open on a device with that name or ID. It is on: Phone, Kitchen, TV.",
  });
  expect((await move("TV")).message).toBe(
    "Spotify doesn't let apps control TV.",
  );
  mine.devices.push({
    ...mine.devices[1],
    id: "other",
    name: "Kitchen",
  } as never);
  expect((await move("Kitchen")).code).toBe("ambiguous");
  await change("move_playback", { device: "other" });
  for (const each of mine.devices) each.is_active = false;
  expect((await errorOf(change("skip_next"))).message).toContain(
    "isn't in use on any device",
  );
});

test("a new playlist is always private", async () => {
  const input = { name: "Trip", description: "For the car" };
  expect(find("create_playlist").actionOf?.(input)).toBe(
    "make the private playlist Trip on Spotify",
  );
  expect(await change("create_playlist", input)).toMatchObject({
    title: "Trip",
    public: false,
    id: expect.any(String),
  });
  expect(mine.playlists.at(-1)).toMatchObject({ public: false, ...input });
  const filled = { name: "Drive", tracks: `${ONE},${TWO}` };
  expect(await previewOf("create_playlist", filled)).toBe(
    "With:\n- Radio1 by Radio\n- Radio2 by Radio",
  );
  const { id } = await change("create_playlist", filled);
  expect(mine.contents[id]).toEqual([ONE, TWO]);
  // There's no way to ask for a public one.
  expect(
    (await errorOf(change("create_playlist", { ...input, public: true }))).code,
  ).toBe("invalid_input");
});

test("a playlist is renamed, filled and emptied, and the approval says what", async () => {
  const update = { playlist: MIX, name: "Mix" };
  expect(await previewOf("update_playlist", update)).toBe(
    "Playlist: RadioMix by Ada, which others can see\nNew name: Mix",
  );
  await change("update_playlist", update);
  expect(mine.playlists[0]).toMatchObject({ name: "Mix", description: "" });
  expect(
    (await errorOf(change("update_playlist", { playlist: MIX }))).message,
  ).toContain("Nothing to change");

  const add = { playlist: MIX, tracks: `${ONE},${TWO}` };
  expect(find("add_to_playlist").actionOf?.(add)).toBe(
    `add 2 tracks to the Spotify playlist ${MIX}`,
  );
  expect(await previewOf("add_to_playlist", add)).toEndWith(
    "Adds:\n- Radio1 by Radio\n- Radio2 by Radio",
  );
  await change("add_to_playlist", add);
  await change("add_to_playlist", { playlist: MIX, tracks: TWO, position: 0 });
  expect(mine.contents[MIX]).toEqual([TWO, ONE, TWO]);

  const remove = { playlist: MIX, tracks: TWO };
  expect(find("remove_from_playlist").actionOf?.(remove)).toBe(
    `take 1 track out of the Spotify playlist ${MIX}`,
  );
  expect(await previewOf("remove_from_playlist", remove)).toContain(
    "Takes out every copy of:\n- Radio2 by Radio",
  );
  await change("remove_from_playlist", remove);
  expect(mine.contents[MIX]).toEqual([ONE]);
});

test("a playlist of somebody else can't be changed, and Spotify says why", async () => {
  const theirs = { playlist: spotifyId("Followed"), tracks: ONE };
  expect(await errorOf(change("add_to_playlist", theirs))).toEqual({
    code: "unauthorized",
    message: "Spotify: You cannot change a playlist you don't own.",
  });
});

test("songs, albums and artists are saved, and taken out again", async () => {
  const album = uriOf("album", "Album1");
  const items = `${ONE},${album}`;
  expect(await previewOf("save", { items })).toBe(
    "It saves:\n- Radio1 by Radio\n- the album Album1 by Radio",
  );
  await change("save", { items });
  expect([ONE, album].every((uri) => mine.library.has(uri))).toBe(true);

  const gone = `${uriOf("artist", "Radio")},${TWO}`;
  expect(await previewOf("unsave", { items: gone })).toBe(
    "It's no longer saved:\n- the artist Radio\n- Radio2 by Radio (not saved now)",
  );
  await change("unsave", { items: gone });
  expect(mine.library.has(uriOf("artist", "Radio"))).toBe(false);
  // A playlist isn't among them, because following one shows on the profile.
  expect(
    (await errorOf(change("save", { items: uriOf("playlist", "RadioMix") })))
      .code,
  ).toBe("invalid_input");
});

test("without Premium, looking works and playing says why not", async () => {
  mine.hasPremium = false;
  expect(await errorOf(change("pause"))).toEqual({
    code: "not_allowed",
    message:
      "Spotify only lets an account with Premium control what's playing.",
  });
  expect((await call("get_playback")).isPlaying).toBe(true);
  await change("save", { items: ONE });
});

test("a sign-in from before does what it did, and the rest says to connect again", async () => {
  const before = contextWith(OLD_ACCESS_TOKEN);
  expect(await spotify.status(before)).toEqual({ account: "Ada" });
  for (const [name, input] of [
    ["search", { query: "radio" }],
    ["get_track", { track: ONE }],
    ["list_playlist_tracks", { playlist: MIX }],
    ["list_my_playlists", {}],
  ] as const) {
    expect(await call(name, input, before)).toEqual(await call(name, input));
  }
  const again = {
    code: "unauthorized",
    message:
      "Spotify wasn't asked for this when it was connected, so nothing was done. Connect it again on the Connectors page.",
  };
  expect(await errorOf(call("get_playback", {}, before))).toEqual(again);
  expect(await errorOf(call("list_liked_songs", {}, before))).toEqual(again);
  for (const [name, input] of [
    ["pause", {}],
    ["create_playlist", { name: "Mine" }],
    ["save", { items: ONE }],
  ] as const) {
    expect(await errorOf(change(name, input, before))).toEqual(again);
  }
  expect(mine.isPlaying).toBe(true);
});

test("when Spotify blocks the app, the tools and the status say so", async () => {
  const everything = [
    () => call("search", { query: "radio" }),
    () => change("pause"),
    () => spotify.status(now),
  ];
  mine.block = "forbidden";
  for (const run of everything) {
    expect(await errorOf(run())).toEqual({
      code: "not_allowed",
      message: expect.stringMatching(
        /^Spotify doesn't let this app in any more\. Either it blocked the app, .*Everything else in Agent Tools goes on working\.$/,
      ),
    });
  }
  mine.block = "quota";
  for (const run of everything) {
    expect(await errorOf(run())).toMatchObject({
      code: "rate_limited",
      message: expect.stringContaining("Spotify has probably blocked the app"),
    });
  }

  // Or its sign-in no longer knows the app.
  mine.block = "app";
  const connection = spotify.connection as OAuthSignIn;
  const client = { app: FAKE_SPOTIFY_APP, settings: {}, redirectUri: "" };
  for (const refused of [
    connection.refresh(client, FAKE_REFRESH_TOKEN),
    connection.app?.check(FAKE_SPOTIFY_APP),
  ]) {
    const error = await refused?.catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AppBlocked);
    // That one would stop the deploy of everything.
    expect(error).not.toBeInstanceOf(AppRefused);
  }
});
