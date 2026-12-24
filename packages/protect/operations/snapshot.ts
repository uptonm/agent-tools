import { ToolError, toolFile } from "@agent-tools/internal";
import { z } from "zod";
import { needKey, type ProtectClient, type ProtectItem } from "../client";
import { cameras, getFromCollection } from "./collections";

const fileNameOf = (camera: string) =>
  `${camera.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "camera"}.jpg`;

export async function takeSnapshot(
  client: ProtectClient,
  ref: string,
  width: number | undefined,
) {
  const camera = await getFromCollection(client, cameras, ref);
  const name = camera.name ?? camera.id;
  const picture = await readPicture(client, camera, width);
  return { camera: name, file: toPicture(fileNameOf(name), picture) };
}

/** From this width on, it's the larger of the two sizes that an API key gets. */
export const LARGE_WIDTH = 1280;

const sizesSchema = z.object({
  featureFlags: z.object({ supportFullHdSnapshot: z.boolean() }),
});

function readPicture(
  client: ProtectClient,
  camera: ProtectItem,
  width: number | undefined,
): Promise<Uint8Array> {
  if (client.localUser) return client.localUser.snapshot(camera.id, width);
  const sizes = sizesSchema.safeParse(camera).data?.featureFlags;
  const hasLarge = sizes?.supportFullHdSnapshot !== false;
  return needKey(client, "take a picture").snapshot(
    camera.id,
    hasLarge && (width ?? LARGE_WIDTH) >= LARGE_WIDTH,
  );
}

function toPicture(name: string, bytes: Uint8Array) {
  try {
    return toolFile(name, "image/jpeg", bytes);
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    throw new ToolError(
      error.code,
      `${error.message} Ask for a smaller width.`,
    );
  }
}
