import { z } from "zod";
import * as collections from "../operations/collections";
import { defineProtectTool } from "../protect-tool";
import { getTool, listTool } from "./collection-tools";

/** Reading which cameras there are, and the views that show them. */
export const cameraListTools = [
  listTool(collections.cameras, {
    name: "protect_list_cameras",
    description: "List UniFi Protect cameras and doorbells with their state.",
  }),
  getTool(collections.cameras, {
    name: "protect_get_camera",
    description: "Get everything UniFi Protect has on one camera. Long.",
  }),
  listTool(collections.liveviews, {
    name: "protect_list_liveviews",
    description: "List UniFi Protect live views, which show several cameras.",
  }),
  getTool(collections.liveviews, {
    name: "protect_get_liveview",
    description: "Get one UniFi Protect live view with its cameras.",
  }),
];

/** Reading the other devices, and the people that Protect knows about. */
export const listTools = [
  defineProtectTool({
    name: "protect_get_nvr",
    description:
      "Get the state and settings of the recorder that runs UniFi Protect: version, uptime and storage.",
    effect: "read",
    input: z.strictObject({}),
    run: async (_input, client) => (await client.everything()).nvr,
  }),
  listTool(collections.lights, {
    name: "protect_list_lights",
    description: "List UniFi Protect lights and whether they're on.",
  }),
  getTool(collections.lights, {
    name: "protect_get_light",
    description: "Get everything UniFi Protect has on one light.",
  }),
  listTool(collections.sensors, {
    name: "protect_list_sensors",
    description:
      "List UniFi Protect sensors: doors, motion, leaks, temperature, humidity and battery.",
  }),
  getTool(collections.sensors, {
    name: "protect_get_sensor",
    description: "Get everything UniFi Protect has on one sensor.",
  }),
  listTool(collections.doorlocks, {
    name: "protect_list_doorlocks",
    description:
      "List UniFi Protect smart locks, whether they're locked, and their battery.",
  }),
  getTool(collections.doorlocks, {
    name: "protect_get_doorlock",
    description: "Get everything UniFi Protect has on one smart lock.",
  }),
  listTool(collections.chimes, {
    name: "protect_list_chimes",
    description: "List UniFi Protect doorbell chimes.",
  }),
  getTool(collections.chimes, {
    name: "protect_get_chime",
    description: "Get everything UniFi Protect has on one doorbell chime.",
  }),
  listTool(collections.viewers, {
    name: "protect_list_viewers",
    description: "List UniFi Protect Viewport displays.",
  }),
  getTool(collections.viewers, {
    name: "protect_get_viewer",
    description: "Get everything UniFi Protect has on one Viewport display.",
  }),
  listTool(collections.bridges, {
    name: "protect_list_bridges",
    description: "List the bridges that connect UniFi Protect sensors.",
  }),
  getTool(collections.bridges, {
    name: "protect_get_bridge",
    description: "Get everything UniFi Protect has on one bridge.",
  }),
  listTool(collections.ringtones, {
    name: "protect_list_ringtones",
    description: "List the ringtones that UniFi Protect chimes can play.",
  }),
  listTool(collections.users, {
    name: "protect_list_users",
    description: "List the people who can use UniFi Protect.",
  }),
  getTool(collections.users, {
    name: "protect_get_user",
    description: "Get one UniFi Protect user with their permissions.",
  }),
  listTool(collections.groups, {
    name: "protect_list_groups",
    description: "List UniFi Protect permission groups.",
  }),
  getTool(collections.groups, {
    name: "protect_get_group",
    description: "Get one UniFi Protect permission group.",
  }),
];
