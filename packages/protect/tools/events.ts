import { z } from "zod";
import {
  EVENT_KINDS,
  getEvent,
  listDetections,
  listEvents,
} from "../operations/events";
import { defineProtectTool } from "../protect-tool";
import { limit, refTo, since, text } from "./inputs";

export const eventTools = [
  defineProtectTool({
    name: "protect_list_events",
    description:
      "List recent UniFi Protect events of every kind, newest first: motion, detections, doorbell rings and disconnects.",
    effect: "read",
    input: z.strictObject({ since: since("1h"), limit: limit(50) }),
    run: (input, client) => listEvents(client, input),
  }),
  defineProtectTool({
    name: "protect_list_detections",
    description:
      "List recent motion or smart detections (person, vehicle, package) from UniFi Protect, newest first.",
    effect: "read",
    input: z.strictObject({
      type: z
        .enum(EVENT_KINDS)
        .default("motion")
        .describe("motion for any movement, smart for recognized things."),
      camera: refTo("camera").optional(),
      since: since("24h"),
      limit: limit(10),
    }),
    run: (input, client) => listDetections(client, input),
  }),
  defineProtectTool({
    name: "protect_get_event",
    description: "Get one UniFi Protect event.",
    effect: "read",
    input: z.strictObject({ id: text().describe("The event's ID.") }),
    run: ({ id }, client) => getEvent(client, id),
  }),
];
