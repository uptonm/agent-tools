import { z } from "zod";
import type { SpotifyContext } from "../connect";

/** Whether the app can sign in and search. An app has no name to show. */
export async function checkStatus({ client }: SpotifyContext) {
  await client.get(
    "/search",
    { q: "a", type: "track", limit: 1 },
    z.object({ tracks: z.object({ total: z.number() }) }),
  );
  return { access: "public catalog" };
}
