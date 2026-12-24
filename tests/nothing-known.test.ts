import { beforeEach, expect, test } from "bun:test";
import { google } from "@agent-tools/google";
import type { Connector, ToolContext } from "@agent-tools/internal";
import { spotify } from "@agent-tools/spotify";
import "./fake-google";
import { accessTo } from "./fake-google-sign-in";
import {
  FAKE_ACCESS_TOKEN,
  mine,
  resetSpotify,
  spotifyId,
} from "./fake-spotify";

/**
 * An agent starts without a single ID or name. The tools that look and need no
 * input have to lead it to all that the other tools take. So each test only
 * uses an ID that it found before.
 */

beforeEach(resetSpotify);

function toolsOf({ service, tools }: Connector, accessToken: string) {
  const context: ToolContext = {
    userId: "user_owner",
    keys: { read: async () => ({ accessToken }) },
  };
  return async (name: string, input: object = {}) => {
    const tool = tools.find((each) => each.name === `${service}_${name}`);
    if (tool?.effect !== "read") throw new Error(`${name} doesn't only look.`);
    // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
    const output = (await tool.run(input, context)) as any;
    return output.content ?? output;
  };
}

const inGoogle = toolsOf(google, accessTo());
const inSpotify = toolsOf(spotify, FAKE_ACCESS_TOKEN);

test("Gmail: labels, mail, drafts and filters", async () => {
  const { labels } = await inGoogle("gmail_list_labels");
  const receipts = labels.find((each: { name: string }) =>
    each.name.includes("Receipts"),
  );
  expect(await inGoogle("gmail_get_label", { id: receipts.id })).toMatchObject({
    name: receipts.name,
  });

  const { messages } = await inGoogle("gmail_list_messages", { details: true });
  const [mail] = messages;
  expect(mail).toMatchObject({ from: expect.any(String) });
  await inGoogle("gmail_get_message", { id: mail.id });
  await inGoogle("gmail_get_thread", { id: mail.threadId });

  // What a draft is about, without opening each one.
  const { drafts } = await inGoogle("gmail_list_drafts", { details: true });
  expect(drafts[0]).toMatchObject({
    id: expect.any(String),
    message: { subject: expect.any(String), snippet: expect.any(String) },
  });
  await inGoogle("gmail_get_draft", { id: drafts[0].id });

  const { filters } = await inGoogle("gmail_list_filters");
  expect(filters[0].id).toEqual(expect.any(String));
});

test("Calendar: every calendar, also a hidden one, and what's on it", async () => {
  const { calendars } = await inGoogle("calendar_list_calendars");
  expect(calendars).toHaveLength(3);
  expect(
    calendars.filter(({ hidden }: { hidden: boolean }) => hidden),
  ).toMatchObject([{ summary: "Old job" }]);
  for (const { id: calendarId } of calendars) {
    await inGoogle("calendar_list_events", { calendarId });
  }
  // The agenda stays as it is in Google Calendar.
  const { events, calendars: shown } = await inGoogle("calendar_get_agenda");
  expect(shown).toHaveLength(2);
  const [{ calendarId, id: eventId }] = events;
  await inGoogle("calendar_get_event", { calendarId, eventId });
});

test("Drive: folders, shared drives, files, and the sheets of a spreadsheet", async () => {
  const { folders } = await inGoogle("drive_list_folders");
  const names = folders.map(({ name }: { name: string }) => name);
  expect(names).toContain("Team");
  const inside = await inGoogle("drive_list_files", {
    q: `'${folders[0].id}' in parents`,
  });
  expect(inside.files).toBeArray();

  const { drives } = await inGoogle("drive_list_shared_drives");
  expect(drives).toMatchObject([
    { name: "Family", hidden: false },
    { name: "Old projects", hidden: true },
  ]);
  const driveId = drives[0].id;
  const shared = await inGoogle("drive_list_folders", { driveId });
  expect(shared.folders).toMatchObject([
    { name: "Recipes", parentId: driveId, driveId },
  ]);
  const { id: folder } = shared.folders[0];
  expect((await inGoogle("drive_list_folders", { folder })).folders).toEqual(
    [],
  );

  const { files } = await inGoogle("drive_list_files");
  const sheet = files.find(({ mimeType }: { mimeType: string }) =>
    mimeType.endsWith("spreadsheet"),
  );
  const { sheets } = await inGoogle("drive_read_sheet", { file: sheet.id });
  const range = sheets[1];
  await inGoogle("drive_read_sheet", { file: sheet.id, range });
  await inGoogle("drive_list_file_access", { file: sheet.id });
});

test("Spotify: devices, playlists, and all that was saved or followed", async () => {
  mine.library.add(`spotify:album:${spotifyId("Album1")}`);
  mine.library.add(`spotify:artist:${spotifyId("Cover")}`);
  const { devices } = await inSpotify("list_devices");
  expect(devices.length).toBeGreaterThan(1);
  const { playlists } = await inSpotify("list_my_playlists");
  await inSpotify("list_playlist_tracks", { playlist: playlists[0].uri });

  const { tracks } = await inSpotify("list_liked_songs");
  await inSpotify("get_track", { track: tracks[0].uri });
  const { albums } = await inSpotify("list_saved_albums");
  expect(albums).toMatchObject([{ savedAt: expect.any(String) }]);
  await inSpotify("list_album_tracks", { album: albums[0].uri });

  // Spotify pages these by the artist before.
  const first = await inSpotify("list_followed_artists", { limit: 1 });
  expect(first).toMatchObject({ total: 2, next: first.artists[0].id });
  const after = first.next;
  const last = await inSpotify("list_followed_artists", { limit: 1, after });
  expect(last.next).toBeNull();
  expect(last.artists[0].id).not.toBe(after);
  await inSpotify("list_artist_albums", { artist: last.artists[0].uri });
});
