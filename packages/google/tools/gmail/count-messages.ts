import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  findIds,
  sampleOf,
  selectionFrom,
} from "../../operations/gmail/select-messages";
import { countThreads } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { ids, q } from "./inputs";
import { MAX_RELABELLED } from "./limits";

export const countMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_count_messages",
  description:
    "Preview a bulk change: how many Gmail messages a search matches, with the first 10. Use it before modifying, trashing or untrashing.",
  effect: "read",
  input: z.strictObject({
    q,
    ids,
    inTrash: z
      .boolean()
      .default(false)
      .describe("Look only in Trash, as untrashing does."),
  }),
  async run({ q, ids = [], inTrash }, client) {
    const selection = selectionFrom(q, ids, { inTrash });
    const [found, sample] = await Promise.all([
      findIds(client, selection, MAX_RELABELLED),
      sampleOf(client, selection),
    ]);
    return untrusted({
      matched: found.ids.length,
      hasMore: found.hasMore,
      sample,
    });
  },
  throughServers: {
    description:
      "Look what a Gmail search finds: how many conversations, with the first 10 messages.",
    run: async ({ q, ids = [], inTrash }, servers) =>
      untrusted(
        await countThreads(servers, selectionFrom(q, ids, { inTrash })),
      ),
  },
});
