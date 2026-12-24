import { toolFile } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { findEntity } from "./find-entity";

/** Larger than this, and we ask for a smaller picture. A tool may return 3 MB. */
const LARGE_BYTES = 3_000_000;
const SMALLER = "width=1920&height=1080";

export async function takeSnapshot(client: AssistantClient, camera: string) {
  const entity = await findEntity(client, {
    domain: "camera",
    ref: camera,
    match: "part",
  });
  const { entity_id } = entity;
  const path = `/api/camera_proxy/${encodeURIComponent(entity_id)}`;
  let image = await client.getImage(path);
  if (image.bytes.byteLength > LARGE_BYTES) {
    image = await client.getImage(`${path}?${SMALLER}`);
  }
  const { mimeType, bytes } = image;
  const type = mimeType.replace("image/", "").replace("jpeg", "jpg");
  return { ...entity, file: toolFile(`${entity_id}.${type}`, mimeType, bytes) };
}
