import { listDevices } from "../../../db/devices";
import { agoAfter, shortDayOf } from "../../../server/time";
import type { Row } from "./devices";

export async function deviceRows(userId: string): Promise<Row[]> {
  const devices = await listDevices(userId);
  return devices.map(
    ({ id, name, isOn, soundMuted, hasEnded, failsSince, lastAt }) => ({
      id,
      name,
      isOn,
      soundMuted,
      hasEnded,
      isFailing: isOn && (hasEnded || failsSince !== undefined),
      about: !isOn
        ? "Off"
        : hasEnded
          ? "Subscription expired"
          : failsSince
            ? `None got there since ${shortDayOf(failsSince)}.`
            : lastAt
              ? `Last one ${agoAfter(lastAt)}`
              : "On",
    }),
  );
}
