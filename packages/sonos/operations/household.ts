import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SonosClient } from "../client";
import { xmlOf } from "../xml";
import { pickOne } from "./pick-one";

export interface Speaker {
  uuid: string;
  /** The room's name. */
  name: string;
  host: string;
  /** Follows another one in its room, such as a stereo pair's right side. */
  hidden: boolean;
}

export interface Group {
  coordinator: Speaker;
  /** Everyone, the coordinator included, without hidden speakers. */
  members: Speaker[];
}

export interface Household {
  /** Hidden ones too. */
  speakers: Speaker[];
  groups: Group[];
}

const memberSchema = z
  .object({
    "@UUID": z.string(),
    "@Location": z.url(),
    "@ZoneName": z.string(),
    "@Invisible": z.string().optional(),
  })
  .transform(
    (member): Speaker => ({
      uuid: member["@UUID"],
      name: member["@ZoneName"],
      host: new URL(member["@Location"]).hostname,
      hidden: member["@Invisible"] === "1",
    }),
  );

const topologySchema = z.object({
  ZoneGroupState: xmlOf(
    z.object({
      ZoneGroupState: z.object({
        ZoneGroups: z.object({
          ZoneGroup: z.array(
            z.object({
              "@Coordinator": z.string(),
              ZoneGroupMember: z.array(memberSchema),
            }),
          ),
        }),
      }),
    }),
  ),
});

const byName = (one: Speaker, other: Speaker) =>
  one.name.localeCompare(other.name);

/** Finds one speaker and asks it about all of them. */
export async function readHousehold(client: SonosClient): Promise<Household> {
  const host = await client.findAnySpeaker();
  const { ZoneGroupState: state } = await client.call(
    { name: "The speaker", host },
    "ZoneGroupTopology",
    "GetZoneGroupState",
    {},
    topologySchema,
  );
  const zones = state.ZoneGroupState.ZoneGroups.ZoneGroup;
  const groups = zones.flatMap((zone) => {
    const members = zone.ZoneGroupMember.filter(({ hidden }) => !hidden);
    const coordinator = members.find(
      ({ uuid }) => uuid === zone["@Coordinator"],
    );
    // A group of only hidden speakers, such as a lone Boost, plays nothing.
    return coordinator ? [{ coordinator, members: members.sort(byName) }] : [];
  });
  return {
    speakers: zones.flatMap((zone) => zone.ZoneGroupMember).sort(byName),
    groups: groups.sort((one, other) =>
      byName(one.coordinator, other.coordinator),
    ),
  };
}

export const roomsOf = ({ groups }: Household) =>
  groups.flatMap(({ members }) => members);

export const findRoom = (household: Household, room: string): Speaker =>
  pickOne("room", room, roomsOf(household), ({ name }) => name);

/** The group a room is in. Without a room there must be only one group. */
export function findGroup(household: Household, room?: string): Group {
  const { groups } = household;
  if (room !== undefined) {
    const speaker = findRoom(household, room);
    const group = groups.find(({ members }) => members.includes(speaker));
    if (group) return group;
  }
  const [only, ...others] = groups;
  if (!only) throw new ToolError("not_found", "Sonos has no rooms.");
  if (others.length > 0) {
    const names = groups.map(({ coordinator }) => coordinator.name);
    throw new ToolError(
      "ambiguous",
      `There are several groups, so say which room: ${names.join(", ")}.`,
    );
  }
  return only;
}

/** For what a room does on its own, such as its volume. */
export const readRoom = async (client: SonosClient, room: string) =>
  findRoom(await readHousehold(client), room);

/** For what a group does together, such as playing. Its coordinator decides. */
export const readCoordinator = async (client: SonosClient, room?: string) =>
  findGroup(await readHousehold(client), room).coordinator;

/** For what every speaker knows, such as the favorites. */
export async function readAnyone(client: SonosClient): Promise<Speaker> {
  const [anyone] = roomsOf(await readHousehold(client));
  if (!anyone) throw new ToolError("not_found", "Sonos has no rooms.");
  return anyone;
}
