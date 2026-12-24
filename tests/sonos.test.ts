import { afterEach, beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { sonos } from "@agent-tools/sonos";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";
import { ALARM_METADATA, ALBUM, RADIO } from "./fake-sonos-data";

let fake: ReturnType<typeof startFakeSonos>;
beforeEach(() => {
  fake = startFakeSonos();
});
afterEach(() => fake.stop());

/** Never without a subnet: that would ask the real network. */
const context = (subnet = FAKE_SUBNET): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ subnet }) },
});

function call(name: string, input: object = {}, subnet?: string) {
  const tool = sonos.tools.find((each) => each.name === `sonos_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const confirm = tool.effect === "read" ? {} : { confirm: true };
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run({ ...confirm, ...input }, context(subnet)) as Promise<any>;
}

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

/** What a person sees who is asked to allow it. */
const previewOf = async (name: string, input: object) =>
  (
    await sonos.tools
      .find((each) => each.name === `sonos_${name}`)
      ?.describe?.(input, context())
  )?.preview;

/** What was changed: "Kitchen Play", and so on. */
const changes = () =>
  fake.takeChanges().map(({ room, action }) => `${room} ${action}`);

test("every tool says what it does to the world, and every change needs confirm", async () => {
  const namesWith = (effect: string) =>
    sonos.tools
      .filter((tool) => tool.effect === effect)
      .map(({ name }) => name.replace("sonos_", ""));
  expect(sonos.tools).toHaveLength(50);
  expect(namesWith("read")).toHaveLength(20);
  expect(namesWith("write")).toEqual(["save_queue", "create_alarm"]);

  const input: Record<string, unknown> = {
    room: "Kitchen",
    target: "Office",
    name: "Dinner",
    id: 7,
    level: 5,
    position: 1,
    uri: "https://radio.example/live",
    url: "https://radio.example/chime.mp3",
    repeat: "all",
    bass: 1,
    duration: "30m",
    time: "06:30",
  };
  for (const tool of sonos.tools.filter(({ effect }) => effect !== "read")) {
    const known = Object.keys(tool.inputSchema.properties ?? {});
    const own = Object.entries(input).filter(([key]) => known.includes(key));
    const values = Object.fromEntries(own);
    if (tool.name === "sonos_seek") values.position = "1:00";
    if (tool.name === "sonos_play_favorite") values.name = "Jazz & Blues";
    expect(await errorOf(tool.run(values, context()))).toEqual({
      code: "confirmation_required",
      message: expect.stringContaining("Nothing was changed"),
    });
  }
  expect(changes()).toEqual([]);
});

test("the household: players, groups and status", async () => {
  const { players } = await call("list_players");
  expect(players).toHaveLength(4);
  expect(players[0]).toEqual({
    room: "Kitchen",
    uuid: "RINCON_A",
    host: "127.77.0.2",
    group: ["Kitchen", "Office"],
    isCoordinator: true,
    isHidden: false,
  });
  expect(
    players.filter(({ isHidden }: { isHidden: boolean }) => isHidden),
  ).toMatchObject([{ room: "Living Room", uuid: "RINCON_D" }]);

  const { player } = await call("get_player", { room: "kitchen" });
  expect(player).toMatchObject({
    model: "Sonos One",
    serial: "serial-RINCON_A",
    mac: "00:00:5E:00:53:01",
    ledOn: true,
  });

  expect(await call("list_groups")).toEqual({
    groups: [
      { coordinator: "Kitchen", rooms: ["Kitchen", "Office"] },
      { coordinator: "Living Room", rooms: ["Living Room"] },
    ],
  });
  const { group } = await call("get_group", { room: "Office" });
  expect(group).toMatchObject({
    coordinator: "Kitchen",
    state: "PLAYING",
    rooms: [
      { room: "Kitchen", volume: 20, muted: false, isCoordinator: true },
      { room: "Office", isCoordinator: false },
    ],
  });
  expect(await sonos.status(context())).toEqual({
    rooms: "Kitchen, Office, Living Room",
    groups: "2",
  });

  // One speaker's address does as well as a subnet.
  expect((await call("list_groups", {}, "127.77.0.4")).groups).toHaveLength(2);
});

test("rooms join, leave, and all go together", async () => {
  expect(
    await call("join_group", { room: "Living Room", target: "Office" }),
  ).toEqual({ room: "Living Room", coordinator: "Kitchen", wasGrouped: false });
  expect(fake.livingRoom.uri).toBe("x-rincon:RINCON_A");
  expect(
    await call("join_group", { room: "Office", target: "Kitchen" }),
  ).toMatchObject({ wasGrouped: true });

  expect(await call("ungroup_all_rooms")).toEqual({
    left: ["Living Room", "Office"],
    failed: [],
  });
  // The one that played goes on.
  expect(fake.kitchen.state).toBe("PLAYING");
  expect(await call("group_all_rooms")).toMatchObject({
    coordinator: "Kitchen",
    joined: ["Living Room", "Office"],
  });
  await call("leave_group", { room: "Office" });
  expect((await call("list_groups")).groups).toHaveLength(2);

  // One stubborn room doesn't stop the others.
  await call("ungroup_all_rooms");
  fake.household.refuse.set("Office SetAVTransportURI", 501);
  expect(await call("group_all_rooms", { room: "Living Room" })).toEqual({
    coordinator: "Living Room",
    joined: ["Kitchen"],
    failed: [{ room: "Office", reason: expect.stringContaining("501") }],
  });
});

test("playing, skipping and what is on", async () => {
  const { groups } = await call("get_now_playing");
  expect(groups[0]).toEqual({
    room: "Kitchen",
    state: "PLAYING",
    title: "<Boxer>",
    artist: "Simon & Garfunkel",
    album: "Songs",
    uri: "x-file-cifs://nas/Music/%3CBoxer%3E.mp3?a=1&b=2",
    position: "0:01:05",
    duration: "0:03:00",
  });
  expect(groups[1]).toMatchObject({ state: "STOPPED", title: null, uri: null });

  // A room that follows hands it to its coordinator.
  expect(await call("pause", { room: "Office" })).toEqual({
    room: "Kitchen",
    done: "pause",
  });
  // Pausing twice is fine.
  await call("pause", { room: "Kitchen" });
  expect(fake.kitchen.state).toBe("PAUSED_PLAYBACK");
  await call("play", { room: "Office" });
  await call("play_previous", { room: "Kitchen" });
  expect(fake.kitchen.track).toBe(1);
  await call("play_next", { room: "Kitchen" });
  await call("seek", { room: "Kitchen", position: "1:30" });
  expect(fake.kitchen).toMatchObject({
    state: "PLAYING",
    track: 2,
    position: "0:01:30",
  });

  // Radio says the song in its own way.
  fake.livingRoom.uri = RADIO.uri;
  fake.livingRoom.streamMetadata =
    '<DIDL-Lite xmlns:r="r"><item id="-1"><dc:title xmlns:dc="d">s123</dc:title><r:streamContent>A-ha - Take On Me</r:streamContent></item></DIDL-Lite>';
  const radio = await call("get_now_playing", { room: "Living Room" });
  expect(radio.groups).toMatchObject([
    { artist: "A-ha", title: "Take On Me", duration: null },
  ]);
});

test("volume and mute, for a room and for a group", async () => {
  expect(await call("get_volume", { room: "Office" })).toEqual({
    room: "Office",
    volume: 20,
    muted: false,
  });
  expect(await call("set_volume", { room: "Office", level: 0 })).toEqual({
    room: "Office",
    volume: 0,
    before: 20,
  });
  expect(fake.kitchen.volumes.Master).toBe("20");
  expect((await call("set_mute", { room: "Office" })).muted).toBe(true);
  expect((await call("set_mute", { room: "Office" })).muted).toBe(false);
  await call("set_mute", { room: "Office", state: "on" });
  expect(fake.office.muted).toBe("1");

  expect(await call("get_group_volume", { room: "Office" })).toEqual({
    coordinator: "Kitchen",
    volume: 15,
  });
  fake.takeChanges();
  await call("set_group_volume", { room: "Office", level: 30 });
  expect(changes()).toEqual([
    "Kitchen SnapshotGroupVolume",
    "Kitchen SetGroupVolume",
  ]);
  expect(fake.kitchen.groupVolume).toBe("30");
  await call("set_group_mute", { room: "Office" });
  expect(fake.kitchen.groupMuted).toBe("1");
  await call("set_group_mute", { room: "Office", state: "off" });
  expect(fake.kitchen.groupMuted).toBe("0");
});

test("the queue", async () => {
  const titles = () => fake.kitchen.queue.map(({ title }) => title);
  expect(
    await call("list_queue", { room: "Office", start: 1, limit: 1 }),
  ).toEqual({
    room: "Kitchen",
    total: 2,
    tracks: [
      {
        position: 2,
        title: "<Boxer>",
        artist: "Simon & Garfunkel",
        album: "Songs",
        duration: "0:03:00",
        uri: "x-file-cifs://nas/Music/%3CBoxer%3E.mp3?a=1&b=2",
      },
    ],
  });

  fake.kitchen.track = 1;
  const uri = "http://files.example/a b.mp3";
  await call("add_to_queue", { room: "Kitchen", uri });
  expect(titles()).toEqual(["Mrs. Robinson", "<Boxer>", "Added"]);
  expect(
    await call("add_to_queue", {
      room: "Kitchen",
      uri,
      next: true,
      play: true,
    }),
  ).toEqual({
    room: "Kitchen",
    uri: "http://files.example/a%20b.mp3",
    firstPosition: 2,
    tracksAdded: 1,
    queueLength: 4,
    playing: true,
  });
  expect(titles()).toEqual(["Mrs. Robinson", "Added", "<Boxer>", "Added"]);
  expect(fake.kitchen).toMatchObject({ track: 2, state: "PLAYING" });

  const { removed } = await call("remove_from_queue", {
    room: "Kitchen",
    position: 3,
  });
  expect(removed.title).toBe("<Boxer>");
  expect(
    await errorOf(call("remove_from_queue", { room: "Kitchen", position: 9 })),
  ).toEqual({
    code: "not_found",
    message: expect.stringContaining("has 3 tracks"),
  });

  expect(
    await call("save_queue", { room: "Kitchen", name: 'Fri & "Sat"' }),
  ).toMatchObject({ playlist: { id: "SQ:8" } });
  expect(fake.household.folders["SQ:"]?.at(-1)?.title).toBe('Fri & "Sat"');

  expect((await call("clear_queue", { room: "Kitchen" })).removed).toBe(3);
  fake.takeChanges();
  expect((await call("clear_queue", { room: "Kitchen" })).removed).toBe(0);
  expect(changes()).toEqual([]);
});

test("a stream plays at once, and a Spotify track through the queue", async () => {
  const play = (uri: string, more = {}) =>
    call("play_uri", { room: "Living Room", uri, ...more });
  expect(await play("https://radio.example:8000/live?a=1&b=2")).toEqual({
    room: "Living Room",
    uri: "x-rincon-mp3radio://radio.example:8000/live?a=1&b=2",
    replacedQueue: false,
  });
  expect(fake.livingRoom).toMatchObject({
    uri: "x-rincon-mp3radio://radio.example:8000/live?a=1&b=2",
    state: "PLAYING",
  });

  const id = "4uLU6hMCjMI75M1A2tKUQC";
  const uri = `x-sonos-spotify:spotify%3atrack%3a${id}?sid=12&flags=8224&sn=7`;
  fake.takeChanges();
  for (const given of [
    `spotify:track:${id}`,
    `https://open.spotify.com/intl-de/track/${id}?si=x`,
  ]) {
    expect(await play(given)).toMatchObject({ uri, replacedQueue: true });
    expect(changes()).toEqual(
      [
        "RemoveAllTracksFromQueue",
        "SetAVTransportURI",
        "AddURIToQueue",
        "Seek",
        "Play",
      ].map((action) => `Living Room ${action}`),
    );
    expect(fake.livingRoom.queue).toMatchObject([{ uri }]);
  }

  expect(await call("list_spotify_accounts")).toEqual({
    accounts: [{ serviceId: 12, account: 7 }],
  });
  fake.household.accounts.push("3081");
  expect(await errorOf(play(`spotify:track:${id}`))).toEqual({
    code: "ambiguous",
    message: expect.stringContaining("7, 9"),
  });
  expect((await play(`spotify:track:${id}`, { spotifyAccount: 9 })).uri).toBe(
    uri.replace("sn=7", "sn=9"),
  );
  expect(
    (await errorOf(play(`spotify:track:${id}`, { spotifyAccount: 8 }))).code,
  ).toBe("not_found");
  fake.household.accounts = [];
  expect((await errorOf(play(`spotify:track:${id}`))).message).toContain(
    "isn't set up",
  );
  expect(
    await errorOf(
      play("https://open.spotify.com/album/5r36AJ6VOJtp00oxSkBZ5h"),
    ),
  ).toEqual({
    code: "invalid_input",
    message: expect.stringContaining("single tracks"),
  });
});

test.each([
  [
    "x-file-cifs://nas/My Music/Song.mp3",
    "x-file-cifs://nas/My%20Music/Song.mp3",
    ['id="S://nas/My%20Music/Song.mp3"', "<dc:title>Song</dc:title>"],
  ],
  ["radio:s42", "x-sonosapi-stream:s42?sid=254&flags=8224&sn=0", ["Broadcast"]],
  [
    "apple:track:123",
    "x-sonos-http:song%3a123.mp4?sid=204",
    ["10032020song%3a123", "SA_RINCON52231_X_#Svc52231-0-Token"],
  ],
  [
    "deezer:track:55",
    "x-sonos-http:tr%3a55.mp3?sid=2&flags=8224&sn=23",
    ["10032020tr%3a55", "SA_RINCON519_X_#Svc519-0-Token"],
  ],
])("%s plays with metadata", async (given, uri, metadata) => {
  await call("play_uri", { room: "Living Room", uri: given });
  expect(fake.livingRoom.uri).toBe(uri);
  for (const part of metadata) {
    expect(fake.livingRoom.metadata).toContain(part);
  }
});

test.each([
  [
    "x-rincon-cpcontainer:1006206cplaylist%3apl.9?sid=204&sn=3",
    "SA_RINCON52231_",
  ],
  [
    "x-rincon-cpcontainer:1006206cplaylist%3asoundcloud%3aplaylists%3a1?sid=160",
    "1006206cplaylist%3asoundcloud",
  ],
  ["x-rincon-cpcontainer:1004006calbum-77?sid=2&sn=1", "SA_RINCON519_"],
])("the album or playlist %s goes in the queue", async (uri, metadata) => {
  await call("play_uri", { room: "Living Room", uri });
  const added = fake
    .takeChanges()
    .find(({ action }) => action === "AddURIToQueue");
  expect(added?.args.EnqueuedURI).toBe(uri);
  expect(added?.args.EnqueuedURIMetaData).toContain(metadata);
  expect(fake.livingRoom.queue).toHaveLength(2);
});

test("favorites and playlists", async () => {
  const { favorites } = await call("list_favorites");
  expect(favorites.slice(0, 3)).toEqual([
    {
      id: "FV:2/1",
      title: "Jazz & Blues",
      upnpClass: "object.item.audioItem.audioBroadcast",
      canPlay: true,
    },
    {
      id: "FV:2/2",
      title: "Best Album",
      upnpClass: "object.container.album.musicAlbum",
      canPlay: true,
    },
    { id: "FV:2/3", title: "Shortcut", upnpClass: null, canPlay: false },
  ]);

  const room = "Living Room";
  await call("play_favorite", { room, name: "jazz & blues" });
  expect(fake.livingRoom).toMatchObject(RADIO);
  fake.takeChanges();
  expect(
    await call("play_favorite", { room, name: "Best Album" }),
  ).toMatchObject({ replacedQueue: true });
  // Everything goes back exactly as it came.
  expect(
    fake.takeChanges().find(({ action }) => action === "AddURIToQueue")?.args,
  ).toMatchObject({
    EnqueuedURI: ALBUM.uri,
    EnqueuedURIMetaData: ALBUM.metadata,
  });
  expect(
    (await errorOf(call("play_favorite", { room, name: "Shortcut" }))).message,
  ).toContain("only opens in the Sonos app");
  expect(
    (await errorOf(call("play_favorite", { room, name: "TWIN" }))).code,
  ).toBe("ambiguous");

  expect((await call("list_playlists")).playlists).toEqual([
    {
      id: "SQ:7",
      name: "Dinner",
      uri: "file:///jffs/settings/savedqueues.rsq#7",
    },
  ]);
  expect(await call("get_playlist", { name: "dinner" })).toMatchObject({
    total: 2,
    tracks: [{ title: "One" }, { title: "Two" }],
  });
  await call("play_playlist", { room, name: "Dinner" });
  expect(fake.livingRoom.queue).toHaveLength(2);
  expect(fake.livingRoom).toMatchObject({ track: 1, state: "PLAYING" });
});

test("the music library and services", async () => {
  const albums = await call("browse_library", { category: "albums" });
  expect(albums).toMatchObject({
    total: 1,
    items: [{ id: "A:ALBUM/Abbey%20Road", title: "Abbey Road" }],
  });
  const inside = await call("browse_library", {
    category: "albums",
    id: albums.items[0].id,
  });
  expect(inside.items).toMatchObject([{ title: "Something" }]);
  const found = await call("search_library", {
    category: "tracks",
    query: "some",
  });
  expect(found.items).toMatchObject([{ artist: "Simon & Garfunkel" }]);

  expect((await call("list_music_services")).services).toEqual([
    {
      id: 204,
      name: "Apple Music",
      signIn: "AppLink",
      uri: "https://apple.example",
    },
    {
      id: 12,
      name: "Spotify",
      signIn: "AppLink",
      uri: "https://spotify.example",
    },
  ]);
});

test("a long queue isn't cut off or garbled", async () => {
  const [first] = fake.kitchen.queue;
  if (!first) throw new Error("no track");
  fake.kitchen.queue = Array.from({ length: 1000 }, () => first);
  const { tracks } = await call("list_queue", { room: "Kitchen", limit: 1000 });
  expect(tracks).toHaveLength(1000);
  expect(tracks[999]).toMatchObject({ position: 1000, title: "Mrs. Robinson" });
});

test("play mode and sleep timer", async () => {
  const room = "Kitchen";
  fake.kitchen.playMode = "SHUFFLE";
  expect(await call("get_play_mode", { room })).toEqual({
    room,
    repeat: "all",
    shuffle: true,
    crossfade: false,
  });
  expect(
    await call("set_play_mode", { room, repeat: "one", crossfade: "on" }),
  ).toEqual({
    room,
    repeat: "one",
    shuffle: true,
    crossfade: true,
    before: { repeat: "all", shuffle: true, crossfade: false },
  });
  expect(fake.kitchen).toMatchObject({
    playMode: "SHUFFLE_REPEAT_ONE",
    crossfade: "1",
  });
  await call("set_play_mode", { room, repeat: "off", shuffle: "off" });
  expect(fake.kitchen.playMode).toBe("NORMAL");

  expect((await call("get_sleep_timer", { room })).remaining).toBeNull();
  await call("set_sleep_timer", { room, duration: "90m" });
  expect((await call("get_sleep_timer", { room })).remaining).toBe("1:30:00");
  await call("set_sleep_timer", { room, duration: "off" });
  expect(fake.kitchen.sleepTimer).toBe("");
});

test("sound settings, with null for what a speaker doesn't have", async () => {
  expect(await call("get_eq", { room: "Kitchen" })).toEqual({
    room: "Kitchen",
    bass: 0,
    treble: 2,
    loudness: true,
    balance: 0,
    nightMode: null,
    speech: null,
  });
  await call("set_eq", {
    room: "Living Room",
    bass: -4,
    treble: 3,
    loudness: "off",
    balance: -30,
    nightMode: "on",
    speech: "off",
  });
  expect(fake.livingRoom).toMatchObject({
    tone: { Bass: "-4", Treble: "3", Loudness: "0" },
    volumes: { LF: "100", RF: "70", Master: "20" },
    eq: { NightMode: "1", DialogLevel: "0" },
  });
  expect((await call("get_eq", { room: "Living Room" })).balance).toBe(-30);
  expect(
    await errorOf(call("set_eq", { room: "Kitchen", nightMode: "on" })),
  ).toEqual({ code: "upstream", message: expect.stringContaining("SetEQ") });
});

test("switching an alarm changes nothing else about it", async () => {
  const { alarms } = await call("list_alarms");
  expect(alarms).toEqual([
    {
      id: 7,
      room: "Kitchen",
      startTime: "07:00:00",
      duration: "02:00:00",
      recurrence: "WEEKDAYS",
      enabled: true,
      volume: 25,
      sound: "the Sonos chime",
      playMode: "SHUFFLE",
      includesGroup: false,
    },
  ]);
  const before = structuredClone(fake.household.alarms);
  expect((await call("disable_alarm", { id: 7 })).alarm.enabled).toBe(false);
  expect(fake.household.alarms).toEqual([
    { ...before[0], Enabled: "0", ProgramMetaData: ALARM_METADATA } as never,
  ]);
  await call("enable_alarm", { id: 7 });
  expect(fake.household.alarms).toEqual(before);
  expect((await call("get_alarm", { id: 7 })).alarm.enabled).toBe(true);
  expect(await errorOf(call("disable_alarm", { id: 8 }))).toEqual({
    code: "not_found",
    message: "No alarm 8. Use: 7.",
  });
  fake.household.alarms = [];
  expect((await call("list_alarms")).alarms).toEqual([]);
});

test("an alarm can be made, changed and deleted, and a refusal shows what is there", async () => {
  const wanted = {
    room: "office",
    time: "06:45",
    recurrence: "fri, Mon",
    volume: 15,
    favorite: "Jazz & Blues",
    duration: "30m",
  };
  expect(await previewOf("create_alarm", wanted)).toBe(
    "A new alarm: 06:45:00 in Office, mon, fri, at volume 15, with Jazz & Blues. It rings out loud for up to 00:30:00, until somebody stops it.",
  );
  expect(fake.household.alarms).toHaveLength(1);

  const { alarm } = await call("create_alarm", wanted);
  expect(alarm).toMatchObject({
    room: "Office",
    startTime: "06:45:00",
    duration: "00:30:00",
    recurrence: "ON_15",
    enabled: true,
    volume: 15,
    sound: "Jazz & Blues",
    includesGroup: false,
  });
  const made = structuredClone(fake.household.alarms[1]);

  const change = { id: alarm.id, time: "07:10", recurrence: "weekends" };
  const said = await previewOf("update_alarm", change);
  expect(said).toContain("06:45:00");
  expect(said).toContain("07:10:00");
  expect(said).toContain("Saturday and Sunday");
  expect(said).not.toContain("Volume");
  expect(fake.household.alarms[1]).toEqual(made as never);
  await call("update_alarm", change);
  expect(fake.household.alarms[1]).toEqual({
    ...made,
    StartTime: "07:10:00",
    Recurrence: "WEEKENDS",
  } as never);

  expect(await previewOf("delete_alarm", { id: alarm.id })).toContain(
    `Would delete alarm ${alarm.id}: 07:10:00 in Office`,
  );
  expect(fake.household.alarms).toHaveLength(2);
  await call("delete_alarm", { id: alarm.id });
  expect(fake.household.alarms).toHaveLength(1);
});

test("the first alarm of a household", async () => {
  fake.household.alarms = [];
  const { alarm } = await call("create_alarm", {
    room: "Kitchen",
    time: "07:00",
  });
  expect(alarm).toMatchObject({
    recurrence: "ONCE",
    volume: 20,
    duration: "01:00:00",
    sound: "the Sonos chime",
  });
});

test("line-in and TV", async () => {
  expect(
    await call("play_line_in", { room: "Office", source: "Kitchen" }),
  ).toEqual({
    room: "Office",
    source: "Kitchen",
    input: "line-in",
    playing: true,
  });
  expect(fake.office.uri).toBe("x-rincon-stream:RINCON_A");
  fake.household.refuse.set("Play", 701);
  expect(
    await call("play_line_in", { room: "Living Room", tv: true }),
  ).toMatchObject({ input: "tv", playing: false });
  expect(fake.livingRoom.uri).toBe("x-sonos-htastream:RINCON_C:spdif");
});

test.each([
  [
    "get_volume",
    { room: "Kit" },
    "not_found",
    "Use: Kitchen, Living Room, Off",
  ],
  ["play", {}, "ambiguous", "Kitchen, Living Room"],
  ["join_group", { room: "Office", target: "office" }, "invalid_input", "same"],
  ["set_volume", { room: "Kitchen", level: 101 }, "invalid_input", "100"],
  ["seek", { room: "Kitchen", position: "1:75" }, "invalid_input", "1:30"],
  ["seek", { room: "Kitchen", position: "9:00" }, "upstream", "711"],
  ["set_eq", { room: "Kitchen" }, "invalid_input", "Nothing to change"],
  ["update_alarm", { id: 7 }, "invalid_input", "Nothing to change"],
  ["update_alarm", { id: 8, volume: 5 }, "not_found", "No alarm 8"],
  ["delete_alarm", { id: 8 }, "not_found", "No alarm 8"],
  [
    "create_alarm",
    { room: "Kitchen", time: "7 am" },
    "invalid_input",
    "07:00 or 18:30",
  ],
  [
    "create_alarm",
    { room: "Kitchen", time: "07:00", recurrence: "someday" },
    "invalid_input",
    "mon,wed,fri",
  ],
  [
    "create_alarm",
    { room: "Kitchen", time: "07:00", favorite: "Nope" },
    "not_found",
    "Jazz & Blues",
  ],
  ["set_play_mode", { room: "Kitchen" }, "invalid_input", "Nothing to change"],
  [
    "set_sleep_timer",
    { room: "Kitchen", duration: "24h" },
    "invalid_input",
    "under a day",
  ],
  ["get_playlist", { name: "Nope" }, "not_found", "Use: Dinner"],
  ["notify", { room: "Kitchen" }, "invalid_input", "either a file or a url"],
  [
    "notify",
    { room: "Kitchen", url: "file:///etc/passwd" },
    "invalid_input",
    "url",
  ],
] as const)("%s %j is refused as %s", async (name, input, code, message) => {
  expect(await errorOf(call(name, input))).toEqual({
    code,
    message: expect.stringContaining(message),
  });
  expect(changes().filter((change) => !change.endsWith("Seek"))).toEqual([]);
});

test("speakers that can't be found, or stop answering", async () => {
  expect(await errorOf(call("list_players", {}, "127.77.1.0/29"))).toEqual({
    code: "upstream",
    message: expect.stringContaining("No Sonos speaker answers at"),
  });
  for (const subnet of ["10.0.0.0/8", "nonsense", "10.0.0.300/24"]) {
    expect((await errorOf(call("list_players", {}, subnet))).code).toBe(
      "invalid_input",
    );
  }
});
