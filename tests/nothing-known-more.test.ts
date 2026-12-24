import { afterAll, expect, test } from "bun:test";
import { assistant } from "@agent-tools/assistant";
import { beszel } from "@agent-tools/beszel";
import { discord } from "@agent-tools/discord";
import { linear } from "@agent-tools/linear";
import { protect } from "@agent-tools/protect";
import { sonos } from "@agent-tools/sonos";
import { uptimeKuma } from "@agent-tools/uptime-kuma";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { FAKE_BOT_TOKEN, FAKE_GUILD } from "./fake-discord";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { KUMA_PASSWORD, KUMA_USERNAME, startFakeKuma } from "./fake-kuma";
import { FAKE_KEY } from "./fake-linear";
import { PROTECT_KEY, PROTECT_LOGIN, startFakeProtect } from "./fake-protect";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";
import { toolsOf } from "./tools-of";

/** Like nothing-known.test.ts: each test only uses an ID or a name that it found before. */

const devices = {
  assistant: startFakeHomeAssistant(),
  beszel: startFakeBeszel(),
  kuma: await startFakeKuma(),
  protect: startFakeProtect(),
  sonos: startFakeSonos(),
};
afterAll(async () => {
  for (const device of Object.values(devices)) await device.stop();
});

const inDiscord = toolsOf(discord, {
  botToken: FAKE_BOT_TOKEN,
  guildId: FAKE_GUILD,
});
const inLinear = toolsOf(linear, { apiKey: FAKE_KEY });
const atBeszel = toolsOf(beszel, {
  address: devices.beszel.address,
  email: BESZEL_EMAIL,
  password: BESZEL_PASSWORD,
});
const atKuma = toolsOf(uptimeKuma, {
  address: devices.kuma.address,
  username: KUMA_USERNAME,
  password: KUMA_PASSWORD,
});
const atHome = toolsOf(assistant, {
  address: devices.assistant.address,
  token: ASSISTANT_TOKEN,
});
const inProtect = toolsOf(protect, {
  address: devices.protect.address,
  ...PROTECT_LOGIN,
  apiKey: PROTECT_KEY,
});
const inSonos = toolsOf(sonos, { subnet: FAKE_SUBNET });

const text = expect.any(String);

test("Discord: the server, its channels, threads, messages and emoji", async () => {
  const { server, channels, categories } = await inDiscord("list_channels");
  expect(server).toEqual(text);
  // The category of a new channel.
  expect(categories[0]).toEqual({ id: text, name: text });

  const [{ id: channelId }] = channels;
  const { messages } = await inDiscord("get_messages", { channelId });
  expect(messages[0]).toMatchObject({ id: text });
  await inDiscord("list_pins", { channelId });

  const { threads } = await inDiscord("list_threads");
  await inDiscord("get_messages", { channelId: threads[0].id });
  const archived = await inDiscord("list_threads", {
    channelId,
    archived: true,
  });
  await inDiscord("get_messages", { channelId: archived.threads[0].id });

  const { emojis } = await inDiscord("list_emojis");
  expect(emojis[0]).toEqual({ name: text, emoji: text, inText: text });
});

test("Linear: from the teams to an issue's comments, archived ones too", async () => {
  const { teams } = await inLinear("list_teams");
  const [{ key: team }] = teams;
  const { issueStates, projectStates } = await inLinear("list_states", {
    team,
  });
  expect(projectStates[0]).toMatchObject({ name: text });
  await inLinear("list_issues", { team, state: issueStates[0].name });
  const { labels } = await inLinear("list_labels", { team });
  expect(labels[0]).toMatchObject({ name: text });
  const { cycles } = await inLinear("list_cycles", { team });
  expect(cycles[0]).toMatchObject({ number: expect.any(Number) });

  const { people } = await inLinear("list_people");
  await inLinear("list_issues", { assignee: people[0].email });
  const { projects } = await inLinear("list_projects");
  const project = projects[0].id;
  await inLinear("get_project", { project });
  await inLinear("list_project_updates", { project });
  await inLinear("list_issues", { project });

  const { issues } = await inLinear("list_issues", { limit: 100 });
  expect(issues.length).toBeGreaterThan(1);
  for (const { identifier: issue } of issues) {
    await inLinear("get_issue", { issue });
    await inLinear("list_issue_history", { issue });
    await inLinear("list_comments", { issue });
  }
  // What linear_restore_issue can bring back.
  await inLinear("list_issues", { archived: true });

  const { documents } = await inLinear("list_documents");
  await inLinear("get_document", { document: documents[0].id });
});

test("Beszel: every system, and its containers, alerts and quiet hours", async () => {
  const { systems } = await atBeszel("list_systems");
  expect(systems).toHaveLength(5);
  for (const { id: system } of systems) {
    await atBeszel("get_system", { system });
    const { containers } = await atBeszel("list_containers", { system });
    for (const { name: container } of containers) {
      await atBeszel("get_container", { system, container });
      await atBeszel("get_container_metrics", { system, container });
    }
    await atBeszel("list_alert_history", { system });
  }
  const { alerts } = await atBeszel("list_alerts");
  expect(alerts[0]).toMatchObject({ id: text, systemName: text });
  const { quietHours } = await atBeszel("list_quiet_hours");
  expect(quietHours[0]).toMatchObject({ id: text });
});

test("Uptime Kuma: every monitor, paused ones too, and every status page", async () => {
  const { monitors } = await atKuma("list_monitors");
  expect(monitors).toHaveLength(4);
  for (const { id: monitor } of monitors) {
    await atKuma("get_monitor", { monitor });
    await atKuma("list_checks", { monitor });
  }
  const paused = monitors.filter((each: { paused: boolean }) => each.paused);
  expect(paused).toMatchObject([{ name: "private" }]);

  const { pages } = await atKuma("list_pages");
  const [{ slug }] = pages;
  expect((await atKuma("get_page", { slug })).page).toMatchObject({ slug });
  const { incidents } = await atKuma("list_incidents", { page: slug });
  expect(incidents[0]).toMatchObject({ title: text });
  const { maintenances } = await atKuma("list_maintenances");
  expect(maintenances[0]).toMatchObject({ id: expect.any(Number) });
});

test("Home Assistant: every room, and everything that can be controlled", async () => {
  const rooms = await atHome("list_rooms");
  expect(rooms).toHaveLength(2);
  const [entity] = rooms[0].entities;
  await atHome("get_state", { entity });
  await atHome("get_history", { entity });

  const states: { entity_id: string }[] = await atHome("list_states");
  const kinds = new Set(states.map(({ entity_id }) => entity_id.split(".")[0]));
  for (const kind of [
    ...["automation", "camera", "climate", "cover", "light", "lock"],
    ...["scene", "script", "switch"],
  ]) {
    expect(kinds).toContain(kind);
  }

  const lists = await atHome("list_todo_items");
  expect(lists[0]).toMatchObject({ list: text, name: text });
  expect(lists[0].items[0]).toMatchObject({ id: text, item: text });
  const [{ entity_id: calendar }] = await atHome("list_calendars");
  await atHome("list_calendar_events", { calendar });
  expect((await atHome("list_helpers"))[0]).toMatchObject({ entity_id: text });
  const targets = await atHome("list_notification_targets");
  expect(targets[0]).toMatchObject({ id: text });
  const [{ domain }] = await atHome("list_services");
  await atHome("list_services", { domain });
});

test("Protect: every camera, event and device, and the alarm's profiles", async () => {
  const { cameras } = await inProtect("list_cameras");
  expect(cameras).toHaveLength(2);
  for (const { id: camera } of cameras) {
    await inProtect("get_camera", { name: camera });
    await inProtect("list_detections", { camera });
  }
  const { events } = await inProtect("list_events");
  await inProtect("get_event", { id: events[0].id });
  for (const kind of [
    ...["light", "sensor", "doorlock", "chime", "viewer", "bridge"],
    ...["liveview", "user", "group"],
  ]) {
    const { [`${kind}s`]: found } = await inProtect(`list_${kind}s`);
    await inProtect(`get_${kind}`, { name: found[0].id });
  }
  const { profiles } = await inProtect("list_alarm_profiles");
  expect(profiles[0]).toMatchObject({ id: text, name: text });
});

test("Sonos: every room, and what it can play", async () => {
  const { players } = await inSonos("list_players");
  const { groups } = await inSonos("list_groups");
  const [{ room }] = players;
  expect(groups[0].rooms).toContain(room);
  for (const name of ["get_player", "get_group", "get_volume", "get_eq"]) {
    await inSonos(name, { room });
  }
  // Several groups play, so these say which rooms there are.
  await expect(inSonos("get_play_mode")).rejects.toThrow(room);
  await inSonos("get_play_mode", { room });
  await inSonos("list_queue", { room });

  const { favorites } = await inSonos("list_favorites");
  expect(favorites[0]).toMatchObject({ title: text });
  const { playlists } = await inSonos("list_playlists");
  await inSonos("get_playlist", { name: playlists[0].name });
  // The input itself says which categories there are.
  const albums = { category: "albums" };
  const { items } = await inSonos("browse_library", albums);
  await inSonos("browse_library", { ...albums, id: items[0].id });
  const { alarms } = await inSonos("list_alarms");
  await inSonos("get_alarm", { id: alarms[0].id });
});
