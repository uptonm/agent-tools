import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

const emojiSchema = z.object({
  id: z.string(),
  name: z.string(),
  animated: z.boolean().default(false),
  /** False when the server lost the boosts that it needs for it. */
  available: z.boolean().default(true),
});

/** The server's own. `emoji` is what a reaction takes, and `inText` is what a message takes. */
export async function listEmojis({ client, guildId }: DiscordContext) {
  const emojis = await client.get(
    `/guilds/${pathPart(guildId)}/emojis`,
    z.array(emojiSchema),
  );
  return {
    emojis: emojis
      .filter(({ available }) => available)
      .map(({ id, name, animated }) => ({
        name,
        emoji: `${name}:${id}`,
        inText: `<${animated ? "a" : ""}:${name}:${id}>`,
      })),
  };
}
