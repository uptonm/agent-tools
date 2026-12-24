import { z } from "zod";
import type { GoogleClient } from "../../client";

const profileSchema = z.object({
  emailAddress: z.string(),
  messagesTotal: z.number().optional(),
  threadsTotal: z.number().optional(),
  historyId: z.string().optional(),
});

export function getProfile(client: GoogleClient) {
  return client.json({ path: ["profile"] }, profileSchema);
}
