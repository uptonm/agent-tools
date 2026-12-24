import { z } from "zod";
import type { GoogleClient } from "../../client";

const labelSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string().optional(),
  messageListVisibility: z.string().optional(),
  labelListVisibility: z.string().optional(),
  messagesTotal: z.number().optional(),
  messagesUnread: z.number().optional(),
  threadsTotal: z.number().optional(),
  threadsUnread: z.number().optional(),
});

export function listLabels(client: GoogleClient) {
  const schema = z.object({ labels: z.array(labelSchema).default([]) });
  return client.json({ path: ["labels"] }, schema);
}

export function getLabel(client: GoogleClient, id: string) {
  return client.json({ path: ["labels", id] }, labelSchema);
}

export function createLabel(client: GoogleClient, name: string) {
  const request = { method: "POST", path: ["labels"], body: { name } } as const;
  return client.json(request, labelSchema);
}

export function deleteLabel(client: GoogleClient, id: string) {
  return client.done({ method: "DELETE", path: ["labels", id] });
}
