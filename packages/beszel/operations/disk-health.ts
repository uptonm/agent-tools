import { z } from "zod";
import { type BeszelClient, MissingCollection, quote } from "../client";
import { optionalDate, optionalNumber, optionalText } from "./fields";
import { findSystem } from "./systems";

const MAX_DISKS = 100;
const MAX_ATTRIBUTES = 64;

/** Attributes are extra detail, so a malformed one is dropped instead of failing its disk. */
const attributeSchema = z
  .object({
    id: optionalNumber,
    n: z.string().min(1),
    v: optionalNumber,
    w: optionalNumber,
    t: optionalNumber,
    rv: optionalNumber,
    rs: optionalText,
    wf: optionalText,
  })
  .transform(({ id, n, v, w, t, rv, rs, wf }) => ({
    id,
    name: n,
    value: v,
    worst: w,
    threshold: t,
    rawValue: rv,
    rawString: rs,
    whenFailed: wf,
  }))
  .nullable()
  .catch(null);

const diskSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    model: optionalText,
    serial: optionalText,
    firmware: optionalText,
    state: optionalText,
    type: optionalText,
    capacity: optionalNumber,
    temp: optionalNumber,
    hours: optionalNumber,
    cycles: optionalNumber,
    attributes: z.array(attributeSchema).catch([]),
    updated: optionalDate,
  })
  .transform((disk) => ({
    id: disk.id,
    name: disk.name,
    model: disk.model,
    serial: disk.serial,
    firmware: disk.firmware,
    state: disk.state,
    type: disk.type,
    capacityBytes: disk.capacity,
    temperatureC: disk.temp,
    powerOnHours: disk.hours,
    powerCycles: disk.cycles,
    attributes: disk.attributes
      .slice(0, MAX_ATTRIBUTES)
      .filter((attribute) => attribute !== null),
    updatedAt: disk.updated,
  }));

export async function getDiskHealth(client: BeszelClient, systemRef: string) {
  const system = await findSystem(client, systemRef);
  try {
    const devices = await client.list("smart_devices", diskSchema, {
      limit: MAX_DISKS,
      filter: `system=${quote(system.id)}`,
      sort: "name",
    });
    if (devices.length > 0) return { system, devices };
    return { system, devices, note: `${system.name} reports no SMART disks.` };
  } catch (error) {
    // Older hubs don't collect it. That is an answer, not a failure.
    if (!(error instanceof MissingCollection)) throw error;
    return { system, devices: [], note: "This hub is too old for SMART data." };
  }
}
