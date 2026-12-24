import type { ProtectClient } from "../client";
import { getToChange, lights } from "./collections";

/** Protect has six steps of brightness. */
const ledLevelOf = (percent: number) =>
  Math.max(1, Math.round((percent / 100) * 6));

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
  await client.update("lights", light.id, {
    lightOnSettings: { isLedForceOn: isOn },
    ...(brightness === undefined
      ? {}
      : { lightDeviceSettings: { ledLevel: ledLevelOf(brightness) } }),
  });
  return { light: light.name, isOn, brightness: brightness ?? null };
}
