import { afterEach, beforeEach, expect, test } from "bun:test";
import { get } from "node:http";
import { ToolError } from "@agent-tools/internal";
import { sonos } from "@agent-tools/sonos";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";

let fake: ReturnType<typeof startFakeSonos>;
beforeEach(() => {
  fake = startFakeSonos();
});
afterEach(() => fake.stop());

const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(5000, 7)]);
const tool = sonos.tools.find(({ name }) => name === "sonos_notify");

function notify(input: object) {
  if (!tool) throw new Error("No tool.");
  return tool.run(
    { confirm: true, ...input },
    {
      userId: "user_owner",
      keys: { read: async () => ({ subnet: FAKE_SUBNET }) },
    },
  );
}
const withFile = (input: object, bytes: Buffer = MP3) =>
  notify({ file: bytes.toString("base64"), ...input });

const errorOf = (running: Promise<unknown>) =>
  running.then(
    () => undefined,
    (reason) => (reason instanceof ToolError ? reason : undefined),
  );

/** What someone in the room would notice. */
const stateOf = ({ kitchen }: typeof fake) => ({
  uri: kitchen.uri,
  state: kitchen.state,
  track: kitchen.track,
  position: kitchen.position,
  volume: kitchen.volumes.Master,
  playMode: kitchen.playMode,
  crossfade: kitchen.crossfade,
  queue: kitchen.queue,
});

test("plays a file and puts everything back", async () => {
  fake.kitchen.playMode = "SHUFFLE";
  fake.kitchen.crossfade = "1";
  const before = structuredClone(stateOf(fake));
  expect(await withFile({ room: "Kitchen", volume: 40 })).toEqual({
    room: "Kitchen",
    ending: "finished",
    before: { state: "PLAYING", volume: 20 },
    restored: "everything",
  });
  expect(fake.kitchen.heard).toEqual([
    { type: "audio/mpeg", bytes: MP3, volume: "40" },
  ]);
  expect(stateOf(fake)).toEqual(before);
});

test("only the speaker can fetch the file, and only while it plays", async () => {
  let url = "";
  const running = withFile({ room: "Kitchen" });
  while (!url) {
    await Bun.sleep(5);
    if (fake.kitchen.uri.startsWith("http://")) url = fake.kitchen.uri;
  }
  const status = (address: string, localAddress: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      get(address, { localAddress }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on("error", reject);
    });
  expect(await status(url, "127.0.0.1")).toBe(404);
  expect(await status(url, fake.kitchen.host)).toBe(200);
  expect(await status(new URL("/x.mp3", url).href, fake.kitchen.host)).toBe(
    404,
  );
  await running;
  expect(await status(url, fake.kitchen.host).catch(() => "closed")).toBe(
    "closed",
  );
});

test("plays a link, and gives up on one that never starts or never ends", async () => {
  const room = "Kitchen";
  const before = structuredClone(stateOf(fake));
  const link = (name: string) => `https://sounds.example/${name}.mp3`;
  expect(await notify({ room, url: link("chime") })).toMatchObject({
    ending: "finished",
  });
  expect(
    await notify({ room, url: link("endless"), seconds: 1 }),
  ).toMatchObject({ ending: "cut-off", restored: "everything" });
  expect(await notify({ room, url: link("silent") })).toMatchObject({
    ending: "never-seen-playing",
  });
  expect(stateOf(fake)).toEqual(before);
});

test("a room that follows another goes back to its group", async () => {
  expect(await withFile({ room: "Office", volume: 50 })).toMatchObject({
    restored: "everything",
  });
  expect(fake.office.heard).toHaveLength(1);
  expect(fake.office.uri).toBe("x-rincon:RINCON_A");
  expect(fake.office.volumes.Master).toBe("20");
  expect(fake.kitchen.state).toBe("PLAYING");
});

test("a second notification waits its turn", async () => {
  const first = withFile({ room: "Kitchen" });
  while (!fake.kitchen.uri.startsWith("http://")) await Bun.sleep(5);
  expect((await errorOf(withFile({ room: "Kitchen" })))?.message).toContain(
    "still playing another notification",
  );
  await first;
  expect(await withFile({ room: "Kitchen" })).toMatchObject({
    ending: "finished",
  });
});

test("says so when something could not be put back", async () => {
  fake.household.refuse.set("SetPlayMode", 712);
  expect(await withFile({ room: "Kitchen" })).toMatchObject({
    restored: expect.stringContaining("Not everything: Kitchen refused"),
  });
  // It plays on, even so.
  expect(fake.kitchen.state).toBe("PLAYING");

  const running = withFile({ room: "Kitchen" });
  while (!fake.kitchen.uri.startsWith("http://")) await Bun.sleep(5);
  fake.household.refuse.set("SetAVTransportURI", 501);
  expect(await errorOf(running)).toMatchObject({
    code: "upstream",
    message: expect.stringContaining("could not be put back"),
  });
});

test("puts everything back when the sound itself is refused", async () => {
  const before = structuredClone(stateOf(fake));
  // The first Play is for the sound, the second to go on with the music.
  const { refuse } = fake.household;
  refuse.set("Play", 714);
  const running = errorOf(withFile({ room: "Kitchen", volume: 60 }));
  while (!fake.household.calls.some(({ action }) => action === "Play")) {
    await Bun.sleep(1);
  }
  refuse.delete("Play");
  expect((await running)?.message).toContain("can't play this kind of file");
  expect(stateOf(fake)).toEqual(before);
});

test("refuses a file that isn't a sound, before touching the speaker", async () => {
  const error = await errorOf(
    withFile({ room: "Kitchen" }, Buffer.from("<html>")),
  );
  expect(error).toMatchObject({ code: "invalid_input" });
  expect(fake.takeChanges()).toEqual([]);
});
