import { z } from "zod";
import type { SpotifyContext } from "../connect";

const profileSchema = z.object({
  id: z.string(),
  display_name: z.string().nullish(),
});

/** Whose sign-in it is. The app itself has no name to show, so it searches. */
export async function checkStatus({
  client,
  isUser,
}: SpotifyContext): Promise<Record<string, string>> {
  if (isUser) {
    const { id, display_name } = await client.get("/me", {}, profileSchema);
    return { account: display_name || id };
  }
  await client.get(
    "/search",
    { q: "a", type: "track", limit: 1 },
    z.object({ tracks: z.object({ total: z.number() }) }),
  );
  return { access: "public catalog" };
}
