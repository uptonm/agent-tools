import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SonosClient } from "../client";
import { xmlOf } from "../xml";
import { type Household, readHousehold, roomsOf } from "./household";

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

const describeAlarm = ({ speakers }: Household, alarm: Alarm) => ({
  id: Number(alarm["@ID"]),
  room: speakers.find(({ uuid }) => uuid === alarm["@RoomUUID"])?.name ?? null,
  startTime: alarm["@StartTime"],
  duration: alarm["@Duration"],
  recurrence: alarm["@Recurrence"],
  enabled: alarm["@Enabled"] === "1",
  volume: Number(alarm["@Volume"]),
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
  await client.tell(speaker, "AlarmClock", "UpdateAlarm", {
    ID: alarm["@ID"],
    StartLocalTime: alarm["@StartTime"],
    Duration: alarm["@Duration"],
    Recurrence: alarm["@Recurrence"],
    Enabled: enabled,
    RoomUUID: alarm["@RoomUUID"],
    ProgramURI: alarm["@ProgramURI"],
    ProgramMetaData: alarm["@ProgramMetaData"],
    PlayMode: alarm["@PlayMode"],
    Volume: alarm["@Volume"],
    IncludeLinkedZones: alarm["@IncludeLinkedZones"],
  });
  return { alarm: { ...describeAlarm(household, alarm), enabled } };
}
