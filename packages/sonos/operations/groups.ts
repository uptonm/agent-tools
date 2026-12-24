import { ToolError } from "@agent-tools/internal";
import type { SonosClient } from "../client";
import {
  findGroup,
  findRoom,
  type Household,
  readHousehold,
  roomsOf,
  type Speaker,
} from "./household";
import { load } from "./play/playable";
import { ifSupported } from "./players";
import { readState } from "./transport";
import { readMute, readVolume } from "./volume";

export async function listGroups(client: SonosClient) {
  const { groups } = await readHousehold(client);
  return {
    groups: groups.map(({ coordinator, members }) => ({
      coordinator: coordinator.name,
      rooms: members.map(({ name }) => name),
    })),
  };
}

export async function getGroup(client: SonosClient, room: string) {
  const { coordinator, members } = findGroup(await readHousehold(client), room);
  const [state, rooms] = await Promise.all([
    readState(client, coordinator),
    Promise.all(
      members.map(async (member) => {
        const [volume, muted] = await Promise.all([
          ifSupported(readVolume(client, member)),
          ifSupported(readMute(client, member)),
        ]);
        return {
          room: member.name,
          uuid: member.uuid,
          host: member.host,
          isCoordinator: member === coordinator,
          volume: volume ?? null,
          muted: muted ?? null,
        };
      }),
    ),
  ]);
  return { group: { coordinator: coordinator.name, state, rooms } };
}

const follow = (client: SonosClient, room: Speaker, coordinator: Speaker) =>
  load(client, room, `x-rincon:${coordinator.uuid}`);

const leave = (client: SonosClient, room: Speaker) =>
  client.tell(room, "AVTransport", "BecomeCoordinatorOfStandaloneGroup");

export async function joinGroup(
  client: SonosClient,
  room: string,
  target: string,
) {
  const household = await readHousehold(client);
  const speaker = findRoom(household, room);
  if (speaker === findRoom(household, target)) {
    throw new ToolError(
      "invalid_input",
      "The room and the target are the same. Name a room of the group to join.",
    );
  }
  const { coordinator, members } = findGroup(household, target);
  const wasGrouped = members.includes(speaker);
  if (!wasGrouped) await follow(client, speaker, coordinator);
  return { room: speaker.name, coordinator: coordinator.name, wasGrouped };
}

export async function leaveGroup(client: SonosClient, room: string) {
  const speaker = findRoom(await readHousehold(client), room);
  await leave(client, speaker);
  return { room: speaker.name };
}

/** Does this to one room after the other, and says which ones didn't work. */
async function eachRoom(
  rooms: Speaker[],
  act: (room: Speaker) => Promise<void>,
) {
  const done: string[] = [];
  const failed: { room: string; reason: string }[] = [];
  for (const room of rooms) {
    try {
      await act(room);
      done.push(room.name);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      failed.push({ room: room.name, reason: error.message });
    }
  }
  const [failure] = failed;
  if (failure && done.length === 0) {
    throw new ToolError("upstream", failure.reason);
  }
  return { done, failed };
}

/** Whose music everyone will hear: that of the room asked for, or the only one that plays. */
async function pickLeader(
  client: SonosClient,
  household: Household,
  room: string | undefined,
): Promise<Speaker> {
  if (room !== undefined) return findGroup(household, room).coordinator;
  const states = await Promise.all(
    household.groups.map(({ coordinator }) => readState(client, coordinator)),
  );
  const playing = household.groups.filter(
    (_, index) => states[index] === "PLAYING",
  );
  // With nothing on, it makes no difference who leads.
  return findGroup({
    ...household,
    groups: playing.length > 0 ? playing : household.groups.slice(0, 1),
  }).coordinator;
}

export async function groupAllRooms(client: SonosClient, room?: string) {
  const household = await readHousehold(client);
  const leader = await pickLeader(client, household, room);
  const others = household.groups.filter(
    ({ coordinator }) => coordinator !== leader,
  );
  const { done, failed } = await eachRoom(
    others.flatMap(({ members }) => members),
    (member) => follow(client, member, leader),
  );
  return { coordinator: leader.name, joined: done, failed };
}

/** Each coordinator keeps playing, on its own. */
export async function ungroupAllRooms(client: SonosClient) {
  const household = await readHousehold(client);
  const coordinators = household.groups.map((group) => group.coordinator);
  const { done, failed } = await eachRoom(
    roomsOf(household).filter((room) => !coordinators.includes(room)),
    (room) => leave(client, room),
  );
  return { left: done, failed };
}
