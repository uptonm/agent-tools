import type { SonosClient } from "../client";
import { readHousehold, roomsOf } from "./household";

/** Whether the speakers can be found, and how many rooms there are. */
export async function checkStatus(client: SonosClient) {
  const household = await readHousehold(client);
  return {
    rooms: roomsOf(household)
      .map(({ name }) => name)
      .join(", "),
    groups: String(household.groups.length),
  };
}
