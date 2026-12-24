import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { needLocalUser, type ProtectClient } from "../client";
import { cameras, getToChange } from "./collections";

export const DIRECTIONS = ["left", "right", "up", "down", "home"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** About 10 degrees on a G4 PTZ. Protect allows up to 4095 at once. */
const STEP = 1000;
const SPEED = 50;

const MOVES: Record<
  Exclude<Direction, "home">,
  { pan: number; tilt: number }
> = {
  left: { pan: -STEP, tilt: 0 },
  right: { pan: STEP, tilt: 0 },
  up: { pan: 0, tilt: STEP },
  down: { pan: 0, tilt: -STEP },
};

const abilitySchema = z.object({
  featureFlags: z.object({ isPtz: z.boolean() }),
});

export async function moveCamera(
  client: ProtectClient,
  ref: string,
  direction: Direction,
) {
  const camera = await getToChange(client, cameras, ref);
  // The official API doesn't say, and then Protect refuses by itself.
  const canMove = abilitySchema.safeParse(camera).data?.featureFlags.isPtz;
  if (canMove === false || (client.localUser && !canMove)) {
    throw new ToolError("invalid_input", `${camera.name} can't pan or tilt.`);
  }
  if (direction === "home") {
    const api = client.official ?? needLocalUser(client, "turn a camera");
    await api.goToHomePosition(camera.id);
  } else {
    const localUser = needLocalUser(client, `turn a camera ${direction}`);
    await localUser.move(camera.id, { ...MOVES[direction], speed: SPEED });
  }
  return { camera: camera.name, direction };
}

export const INFRARED_MODES = ["on", "off", "auto"] as const;

/** The light a camera uses to see in the dark. */
export async function setInfrared(
  client: ProtectClient,
  ref: string,
  mode: (typeof INFRARED_MODES)[number],
) {
  const localUser = needLocalUser(client, "set a camera's infrared light");
  const camera = await getToChange(client, cameras, ref);
  await localUser.update("cameras", camera.id, {
    ispSettings: { irLedMode: mode },
  });
  return { camera: camera.name, feature: "ir", state: mode };
}

const ledSettingsSchema = z.object({ ledSettings: z.looseObject({}) });

/**
 * The flood light, on cameras that have one. On the others `isEnabled` is the
 * status light, which is all there is to switch. The official API has the same
 * fields, but doesn't say which cameras have a flood light.
 */
export async function setSpotlight(
  client: ProtectClient,
  ref: string,
  isOn: boolean,
) {
  const localUser = needLocalUser(client, "switch a camera's light");
  const camera = await getToChange(client, cameras, ref);
  const settings = ledSettingsSchema.safeParse(camera).data?.ledSettings;
  const hasFloodLight = settings !== undefined && "floodLed" in settings;
  await localUser.update("cameras", camera.id, {
    ledSettings: {
      isEnabled: isOn,
      ...(hasFloodLight ? { floodLed: isOn } : {}),
    },
  });
  return {
    camera: camera.name,
    feature: hasFloodLight ? "flood light" : "status light",
    state: isOn ? "on" : "off",
  };
}

/** Opens two-way audio. The address only works on the home network. */
export async function openTalkback(client: ProtectClient, ref: string) {
  const camera = await getToChange(client, cameras, ref);
  if (!client.official) {
    const localUser = needLocalUser(client, "talk through a camera");
    return {
      camera: camera.name,
      url: await localUser.talkbackUrl(camera.id),
      hint: "Connect to this WebSocket from the home network and send AAC audio in ADTS frames.",
    };
  }
  const { url, codec, samplingRate } = await client.official.talkback(
    camera.id,
  );
  return {
    camera: camera.name,
    url,
    hint: `Send ${codec} audio with ${samplingRate} samples a second to this address, from the home network.`,
  };
}
