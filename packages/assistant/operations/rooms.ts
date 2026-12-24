import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";

/**
 * Home Assistant calls a room an area. Its REST API only tells templates about
 * them. Floors are there since 2024.4.
 */
export const ROOMS_TEMPLATE = `
{%- set found = namespace(rooms=[]) -%}
{%- for id in areas() -%}
  {%- set name = area_name(id) -%}
  {%- set floor = floor_name(name) if floor_name is defined else none -%}
  {%- set entities = area_entities(id) | list -%}
  {%- set found.rooms = found.rooms + [{"id": id, "name": name, "floor": floor, "entities": entities}] -%}
{%- endfor -%}
{{ found.rooms | to_json }}`.trim();

const roomsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    floor: z.string().nullable(),
    entities: z.array(z.string()),
  }),
);

export async function listRooms(client: AssistantClient, domain?: string) {
  const text = await client.render("/api/template", {
    template: ROOMS_TEMPLATE,
  });
  const rooms = z.string().transform(readJson).pipe(roomsSchema);
  const { success, data } = rooms.safeParse(text);
  if (!success) {
    throw new ToolError(
      "upstream",
      "Home Assistant sent its rooms in a form that isn't known here.",
    );
  }
  if (!domain) return data;
  return data.map(({ entities, ...room }) => ({
    ...room,
    entities: entities.filter((id) => id.startsWith(`${domain}.`)),
  }));
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
