import { ToolError, toolFile } from "@agent-tools/internal";
import type { ProtectClient } from "../client";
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
  const picture = await client.snapshot(camera.id, width);
  return { camera: name, file: toPicture(fileNameOf(name), picture) };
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
