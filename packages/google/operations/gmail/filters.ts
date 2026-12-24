import { z } from "zod";
import type { GoogleClient } from "../../client";

const PATH = ["settings", "filters"];

const filterSchema = z.object({
  id: z.string(),
  criteria: z
    .looseObject({
      from: z.string().optional(),
      to: z.string().optional(),
      subject: z.string().optional(),
      query: z.string().optional(),
      hasAttachment: z.boolean().optional(),
    })
    .default({}),
  action: z
    .looseObject({
      addLabelIds: z.array(z.string()).optional(),
      removeLabelIds: z.array(z.string()).optional(),
    })
    .default({}),
});

export type NewFilter = Omit<z.input<typeof filterSchema>, "id">;

export async function listFilters(client: GoogleClient) {
  const schema = z.object({ filter: z.array(filterSchema).default([]) });
  const { filter } = await client.json({ path: PATH }, schema);
  return { filters: filter };
}

export function createFilter(client: GoogleClient, filter: NewFilter) {
  const request = { method: "POST", path: PATH, body: filter } as const;
  return client.json(request, filterSchema);
}

export function deleteFilter(client: GoogleClient, id: string) {
  return client.done({ method: "DELETE", path: [...PATH, id] });
}
