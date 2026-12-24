import { z } from "zod";
import { open, seal } from "../../../server/sealed";

const PURPOSE = "notice";

const noticeSchema = z.object({
  text: z.string(),
  /** Where to go on, at the service. It may be part of the text already. */
  link: z.url().optional(),
  /** What the service said about itself, by name, when it was just connected. */
  facts: z.array(z.tuple([z.string(), z.string()])).optional(),
  /** `bad` when what the user wanted didn't happen. */
  tone: z.enum(["success", "info", "danger"]).default("success"),
});
export type Notice = z.output<typeof noticeSchema>;

/** A page with a message. Sealed, so a link from elsewhere can't put words on it. */
export function noticePath(
  userId: string,
  page: string,
  notice: z.input<typeof noticeSchema>,
) {
  const sealed = seal(userId, PURPOSE, JSON.stringify(notice));
  return `${page}?${new URLSearchParams({ notice: sealed })}`;
}

export function readNotice(
  userId: string,
  notice: unknown,
): Notice | undefined {
  if (typeof notice !== "string") return undefined;
  const text = open(userId, PURPOSE, notice);
  return text === undefined ? undefined : noticeSchema.parse(JSON.parse(text));
}
