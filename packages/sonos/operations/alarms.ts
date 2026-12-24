import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SonosClient } from "../client";
import { xmlOf } from "../xml";
import { readMetadata } from "./didl";
import {
  findRoom,
  type Household,
  readHousehold,
  roomsOf,
  type Speaker,
} from "./household";
import { findFavorite } from "./play/favorites";

/** Everything as Sonos sends it, because changing one thing means sending it all back. */
const alarmSchema = z.object({
  "@ID": z.string(),
  "@StartTime": z.string(),
  "@Duration": z.string(),
  "@Recurrence": z.string(),
  "@Enabled": z.string(),
  "@RoomUUID": z.string(),
  "@ProgramURI": z.string(),
  "@ProgramMetaData": z.string(),
  "@PlayMode": z.string(),
  "@Volume": z.string(),
  "@IncludeLinkedZones": z.string(),
});
type Alarm = z.output<typeof alarmSchema>;

const alarmsSchema = z.object({
  CurrentAlarmList: xmlOf(
    z.object({
      Alarms: z
        .object({ Alarm: z.array(alarmSchema).default([]) })
        .or(z.literal("").transform(() => ({ Alarm: [] }))),
    }),
  ),
});

async function readAlarms(client: SonosClient) {
  const household = await readHousehold(client);
  const [speaker] = roomsOf(household);
  if (!speaker) throw new ToolError("not_found", "Sonos has no rooms.");
  const { CurrentAlarmList } = await client.call(
    speaker,
    "AlarmClock",
    "ListAlarms",
    {},
    alarmsSchema,
  );
  return { household, speaker, alarms: CurrentAlarmList.Alarms.Alarm };
}

/** Sonos's own chime, which it plays as well when it can't reach the other sound. */
const CHIME = "x-rincon-buzzer:0";

const soundOf = (alarm: Alarm) =>
  alarm["@ProgramURI"] === CHIME
    ? "the Sonos chime"
    : (readMetadata(alarm["@ProgramMetaData"])?.title ?? alarm["@ProgramURI"]);

/** `sound` is the name of what it plays, for a favorite whose own data lacks one. */
const describeAlarm = (
  { speakers }: Household,
  alarm: Alarm,
  sound = soundOf(alarm),
) => ({
  id: Number(alarm["@ID"]),
  room: speakers.find(({ uuid }) => uuid === alarm["@RoomUUID"])?.name ?? null,
  startTime: alarm["@StartTime"],
  duration: alarm["@Duration"],
  recurrence: alarm["@Recurrence"],
  enabled: alarm["@Enabled"] === "1",
  volume: Number(alarm["@Volume"]),
  sound,
  playMode: alarm["@PlayMode"],
  includesGroup: alarm["@IncludeLinkedZones"] === "1",
});

export async function listAlarms(client: SonosClient) {
  const { household, alarms } = await readAlarms(client);
  return { alarms: alarms.map((alarm) => describeAlarm(household, alarm)) };
}

function findAlarm(alarms: Alarm[], id: number): Alarm {
  const alarm = alarms.find((each) => Number(each["@ID"]) === id);
  if (alarm) return alarm;
  const ids = alarms.map((each) => each["@ID"]).join(", ");
  throw new ToolError(
    "not_found",
    ids ? `No alarm ${id}. Use: ${ids}.` : "Sonos has no alarms.",
  );
}

export async function getAlarm(client: SonosClient, id: number) {
  const { household, alarms } = await readAlarms(client);
  return { alarm: describeAlarm(household, findAlarm(alarms, id)) };
}

export async function switchAlarm(
  client: SonosClient,
  id: number,
  enabled: boolean,
) {
  const { household, speaker, alarms } = await readAlarms(client);
  const alarm = findAlarm(alarms, id);
  await saveAlarm(client, speaker, { ...alarm, "@Enabled": toFlag(enabled) });
  return { alarm: { ...describeAlarm(household, alarm), enabled } };
}

const toFlag = (isOn: boolean) => (isOn ? "1" : "0");

const toArguments = (alarm: Omit<Alarm, "@ID">) => ({
  StartLocalTime: alarm["@StartTime"],
  Duration: alarm["@Duration"],
  Recurrence: alarm["@Recurrence"],
  Enabled: alarm["@Enabled"],
  RoomUUID: alarm["@RoomUUID"],
  ProgramURI: alarm["@ProgramURI"],
  ProgramMetaData: alarm["@ProgramMetaData"],
  PlayMode: alarm["@PlayMode"],
  Volume: alarm["@Volume"],
  IncludeLinkedZones: alarm["@IncludeLinkedZones"],
});

const saveAlarm = (client: SonosClient, speaker: Speaker, alarm: Alarm) =>
  client.tell(speaker, "AlarmClock", "UpdateAlarm", {
    ID: alarm["@ID"],
    ...toArguments(alarm),
  });

/** What a person sets. The rest of an alarm stays as it is. */
export interface AlarmSettings {
  room?: string | undefined;
  /** `07:00:00` */
  time?: string | undefined;
  /** As Sonos writes it, from `parseDays`. */
  recurrence?: string | undefined;
  volume?: number | undefined;
  favorite?: string | undefined;
  /** `02:00:00` */
  duration?: string | undefined;
  includesGroup?: boolean | undefined;
}

/** Looks up the room and the sound, and puts them in with the others. */
async function applySettings(
  client: SonosClient,
  { household, speaker }: { household: Household; speaker: Speaker },
  alarm: Alarm,
  settings: AlarmSettings,
): Promise<{ alarm: Alarm; sound?: string | undefined }> {
  const { room, time, recurrence, volume, duration, includesGroup } = settings;
  const favorite =
    settings.favorite === undefined
      ? undefined
      : await findFavorite(client, speaker, settings.favorite);
  const changed: Alarm = {
    ...alarm,
    ...(room !== undefined && { "@RoomUUID": findRoom(household, room).uuid }),
    ...(time !== undefined && { "@StartTime": time }),
    ...(recurrence !== undefined && { "@Recurrence": recurrence }),
    ...(volume !== undefined && { "@Volume": String(volume) }),
    ...(duration !== undefined && { "@Duration": duration }),
    ...(includesGroup !== undefined && {
      "@IncludeLinkedZones": toFlag(includesGroup),
    }),
    ...(favorite && {
      "@ProgramURI": favorite.uri,
      "@ProgramMetaData": favorite.metadata,
    }),
  };
  return { alarm: changed, sound: favorite?.title ?? undefined };
}

const NAMES: Record<string, string> = {
  ONCE: "once",
  DAILY: "every day",
  WEEKDAYS: "Monday to Friday",
  WEEKENDS: "Saturday and Sunday",
};
/** Sonos counts from Sunday: `ON_135` is Monday, Wednesday and Friday. */
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const showDays = (recurrence: string) =>
  NAMES[recurrence] ??
  [...recurrence.replace("ON_", "")]
    .map((day) => DAYS[Number(day)] ?? day)
    .join(", ");

/** Reads `once`, `daily`, `weekdays`, `weekends` or `mon,wed,fri`. Undefined for anything else. */
export function parseDays(text: string): string | undefined {
  const name = text.trim().toUpperCase();
  if (name in NAMES) return name;
  const days = text
    .toLowerCase()
    .split(",")
    .map((day) => DAYS.indexOf(day.trim()));
  if (days.includes(-1)) return undefined;
  return `ON_${[...new Set(days)].toSorted().join("")}`;
}

const inWords = ({
  room,
  startTime,
  recurrence,
  volume,
  sound,
  enabled,
}: ReturnType<typeof describeAlarm>) =>
  `${startTime} in ${room ?? "a room that's gone"}, ${showDays(recurrence)}, at volume ${volume}, with ${sound}${enabled ? "" : ". It's off"}`;

export async function planNewAlarm(
  client: SonosClient,
  settings: AlarmSettings,
): Promise<Plan> {
  const home = await readAlarms(client);
  const { household, speaker } = home;
  const usual: Alarm = {
    "@ID": "",
    "@StartTime": "",
    "@Duration": "01:00:00",
    "@Recurrence": "ONCE",
    "@Enabled": "1",
    "@RoomUUID": speaker.uuid,
    "@ProgramURI": CHIME,
    "@ProgramMetaData": "",
    "@PlayMode": "NORMAL",
    "@Volume": "20",
    "@IncludeLinkedZones": "0",
  };
  const { alarm, sound } = await applySettings(client, home, usual, settings);
  const { id: _none, ...described } = describeAlarm(household, alarm, sound);
  return {
    description: `A new alarm: ${inWords({ id: 0, ...described })}. It rings out loud for up to ${alarm["@Duration"]}, until somebody stops it.`,
    async apply() {
      const { AssignedID } = await client.call(
        speaker,
        "AlarmClock",
        "CreateAlarm",
        toArguments(alarm),
        z.object({ AssignedID: z.string() }),
      );
      return { alarm: { id: Number(AssignedID), ...described } };
    },
  };
}

export async function planAlarmChange(
  client: SonosClient,
  { id, ...settings }: AlarmSettings & { id: number },
): Promise<Plan> {
  const home = await readAlarms(client);
  const { household, speaker, alarms } = home;
  const old = findAlarm(alarms, id);
  const { alarm, sound } = await applySettings(client, home, old, settings);
  const before = describeAlarm(household, old);
  const after = describeAlarm(household, alarm, sound);
  const lines = describeChanges([
    { name: "Time", before: before.startTime, after: after.startTime },
    { name: "Room", before: before.room, after: after.room },
    {
      name: "Days",
      before: showDays(before.recurrence),
      after: showDays(after.recurrence),
    },
    { name: "Volume", before: before.volume, after: after.volume },
    { name: "Sound", before: before.sound, after: after.sound },
    {
      name: "Rings for at most",
      before: before.duration,
      after: after.duration,
    },
    {
      name: "With its group",
      before: before.includesGroup,
      after: after.includesGroup,
    },
  ]);
  return {
    description: [
      `Alarm ${id}: ${inWords(before)}`,
      ...(lines.length > 0 ? lines : ["Nothing would change."]),
    ].join("\n"),
    async apply() {
      await saveAlarm(client, speaker, alarm);
      return { alarm: after };
    },
  };
}

export async function planAlarmDeletion(
  client: SonosClient,
  { id }: { id: number },
): Promise<Plan> {
  const { household, speaker, alarms } = await readAlarms(client);
  const alarm = findAlarm(alarms, id);
  const described = describeAlarm(household, alarm);
  return {
    description: `Would delete alarm ${id}: ${inWords(described)}. It can't be brought back.`,
    async apply() {
      await client.tell(speaker, "AlarmClock", "DestroyAlarm", {
        ID: alarm["@ID"],
      });
      return { deleted: described };
    },
  };
}
