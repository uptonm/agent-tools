import { foundSchema } from "@agent-tools/internal";
import { z } from "zod";
import { open, seal } from "../../../sealed";

const PURPOSE = "draft";

/** Forms name the address in here that a search found with a certificate somebody vouches for. */
export const TRUSTED = "trusted";

export const pathOf = (service: string) => `/connectors/${service}`;

/** What the user is in the middle of for one connector. Never holds a secret. */
const draftSchema = z.object({
  service: z.string(),
  /** What just happened. */
  text: z.string(),
  /** `bad` when what the user wanted didn't happen. */
  tone: z.enum(["success", "info", "danger"]).default("success"),
  /** Where a search found it. Only suggestions: a chosen one is treated like one that was typed in. */
  found: foundSchema.default([]),
  /** What the user had entered. */
  entered: z.record(z.string(), z.string()).default({}),
  /** Its form named this address as TRUSTED. */
  trusted: z.string().default(""),
  /** Whether to offer to forget the secrets of the old address. */
  mayForget: z.boolean().default(false),
});
export type Draft = z.output<typeof draftSchema>;

/** The page of this connector. Sealed, as notices are. */
export function draftPath(
  userId: string,
  draft: z.input<typeof draftSchema>,
): string {
  const sealed = seal(userId, PURPOSE, JSON.stringify(draft));
  return `${pathOf(draft.service)}?${new URLSearchParams({ draft: sealed })}`;
}

export function readDraft(userId: string, draft: unknown): Draft | undefined {
  if (typeof draft !== "string") return undefined;
  const text = open(userId, PURPOSE, draft);
  return text === undefined ? undefined : draftSchema.parse(JSON.parse(text));
}
