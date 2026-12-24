import { needLocalUser, type ProtectClient } from "../client";
import { getToChange, lights } from "./collections";

/** Protect has six steps of brightness. */
const ledLevelOf = (percent: number) =>
  Math.max(1, Math.round((percent / 100) * 6));

/** Which way a toggle would turn it. */
export async function describeToggle(client: ProtectClient, ref: string) {
  const { name, isLightOn } = await getToChange(client, lights, ref);
  return `${name} is ${isLightOn ? "on" : "off"} now. This would turn it ${isLightOn ? "off" : "on"}.`;
}

/** `isOn` left out turns it the other way. */
export async function setLight(
  client: ProtectClient,
  ref: string,
  change: { isOn?: boolean; brightness?: number | undefined },
) {
  const light = await getToChange(client, lights, ref);
  const isOn = change.isOn ?? !light.isLightOn;
  // Turning a light off keeps its brightness for the next time.
  const brightness = isOn ? change.brightness : undefined;
  const ledLevel =
    brightness === undefined ? undefined : ledLevelOf(brightness);
  if (client.official) {
    await client.official.setLight(light.id, { isOn, ledLevel });
  } else {
    const localUser = needLocalUser(client, "switch lights");
    await localUser.update("lights", light.id, {
      lightOnSettings: { isLedForceOn: isOn },
      ...(ledLevel !== undefined && { lightDeviceSettings: { ledLevel } }),
    });
  }
  return { light: light.name, isOn, brightness: brightness ?? null };
}
