import { foundSchema } from "@agent-tools/internal";
import { z } from "zod";
import { open, seal } from "../../../sealed";

const PURPOSE = "draft";

/** What the user is in the middle of for one connector. Never holds a secret. */
const draftSchema = z.object({
  service: z.string(),
  /** What just happened. */
  text: z.string(),
  /** Where a search found it. Only suggestions: a chosen one is treated like one that was typed in. */
  found: foundSchema.default([]),
  /** What the user had entered. */
  entered: z.record(z.string(), z.string()).default({}),
  /** Whether to offer to forget the secrets of the old address. */
  mayForget: z.boolean().default(false),
});
export type Draft = z.output<typeof draftSchema>;

/** The Connectors page, at this connector. Sealed, as notices are. */
export function draftPath(
  userId: string,
  draft: z.input<typeof draftSchema>,
): string {
  const sealed = seal(userId, PURPOSE, JSON.stringify(draft));
  return `/connectors?${new URLSearchParams({ draft: sealed })}#${draft.service}`;
}

export function readDraft(userId: string, draft: unknown): Draft | undefined {
  if (typeof draft !== "string") return undefined;
  const text = open(userId, PURPOSE, draft);
  return text === undefined ? undefined : draftSchema.parse(JSON.parse(text));
}
