import type { CollectionKey, ProtectClient, ProtectItem } from "../client";
import { findOne } from "./find-one";

/** One kind of thing Protect knows about. */
export interface Collection {
  readonly key: CollectionKey;
  /** For people: "camera". */
  readonly one: string;
  /** The fields worth listing, after the ID and name. */
  readonly fields: readonly string[];
}

const DEVICE = ["marketName", "state", "firmwareVersion", "lastSeen"];

export const cameras: Collection = {
  key: "cameras",
  one: "camera",
  fields: [
    ...DEVICE,
    "isRecording",
    "isMotionDetected",
    "lastMotion",
    "lcdMessage",
  ],
};

export const lights: Collection = {
  key: "lights",
  one: "light",
  fields: [...DEVICE, "isLightOn", "isDark", "lastMotion", "camera"],
};

export const sensors: Collection = {
  key: "sensors",
  one: "sensor",
  fields: [
    ...DEVICE,
    "mountType",
    "isOpened",
    "isMotionDetected",
    "leakDetectedAt",
    "batteryStatus",
    "stats",
  ],
};

export const doorlocks: Collection = {
  key: "doorlocks",
  one: "smart lock",
  fields: [...DEVICE, "lockStatus", "batteryStatus", "camera"],
};

export const chimes: Collection = {
  key: "chimes",
  one: "chime",
  fields: [...DEVICE, "volume", "lastRing", "cameraIds", "ringSettings"],
};

export const viewers: Collection = {
  key: "viewers",
  one: "viewer",
  fields: [...DEVICE, "liveview"],
};

export const bridges: Collection = {
  key: "bridges",
  one: "bridge",
  fields: DEVICE,
};

export const liveviews: Collection = {
  key: "liveviews",
  one: "live view",
  fields: ["isDefault", "isGlobal", "layout", "owner"],
};

export const ringtones: Collection = {
  key: "ringtones",
  one: "ringtone",
  fields: ["isDefault", "size"],
};

export const users: Collection = {
  key: "users",
  one: "user",
  fields: ["localUsername", "email", "isOwner", "groups"],
};

export const groups: Collection = {
  key: "groups",
  one: "permission group",
  fields: ["type", "isDefault", "permissions"],
};

const toRow = (item: ProtectItem, fields: readonly string[]) => ({
  id: item.id,
  name: item.name ?? null,
  ...Object.fromEntries(
    fields.flatMap((field) =>
      item[field] === undefined ? [] : [[field, item[field]]],
    ),
  ),
});

export async function listCollection(
  client: ProtectClient,
  { key, fields }: Collection,
  full: boolean,
) {
  const items = await client.list(key);
  return { [key]: full ? items : items.map((item) => toRow(item, fields)) };
}

export async function getFromCollection(
  client: ProtectClient,
  { key, one }: Collection,
  ref: string,
): Promise<ProtectItem> {
  const items = await client.list(key);
  return findOne(one, items, ref, { exactly: false });
}

/** For changing one. Only its ID or its exact name will do. */
export async function getToChange(
  client: ProtectClient,
  { key, one }: Collection,
  ref: string,
): Promise<ProtectItem> {
  const items = await client.list(key);
  return findOne(one, items, ref, { exactly: true });
}
