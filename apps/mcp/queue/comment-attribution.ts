import { seal, unseal } from "@agent-tools/internal";
import { z } from "zod";
import { ownAddress } from "../server/own-address";
import { settings } from "../server/settings";

const attribution = z.object({
  agentId: z.string(),
  name: z.string(),
  run: z.uuid().optional(),
});
export type CommentAttribution = z.infer<typeof attribution>;

const labelOf = (userId: string, issue: string, comment: string) =>
  JSON.stringify(["task comment attribution", userId, issue, comment]);

export function commentByline(
  userId: string,
  issue: string,
  id: string,
  author: CommentAttribution,
) {
  const token = seal(
    settings().KEY_ENCRYPTION_KEY,
    labelOf(userId, issue, id),
    JSON.stringify(author),
  );
  const name = author.name.replace(/[^\p{L}\p{N} ]/gu, " ").trim();
  const role = author.run
    ? `worker run ${author.run}`
    : "on behalf of the owner";
  return `${name || "Agent"} · ${role} · [Agent Tools](${ownAddress()}/tasks/${issue}#comment-attribution-${token})\n\n`;
}

export function attributedComment(
  userId: string,
  issue: string,
  { id, body }: { id: string; body: string },
) {
  const byline =
    /^[^\n]* · \[Agent Tools\]\(https:\/\/[^\s)]+#comment-attribution-([\w+/=]+)\)\r?\n\r?\n/.exec(
      body,
    );
  const token = byline?.[1];
  if (byline && token) {
    try {
      const opened = unseal(
        settings().KEY_ENCRYPTION_KEY,
        labelOf(userId, issue, id),
        token,
      );
      return {
        author: attribution.parse(JSON.parse(opened)),
        body: body.slice(byline[0].length),
        byline: byline[0],
      };
    } catch {
      // A byline copied from another comment carries no authority here.
    }
  }
  return { body };
}
