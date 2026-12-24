import { z } from "zod";
import { open, seal } from "../../../sealed";

const PURPOSE = "notice";

const noticeSchema = z.object({
  text: z.string(),
  /** Where to go on, at the service. */
  link: z.url().optional(),
});
export type Notice = z.output<typeof noticeSchema>;

/** A page with a message. Sealed, so a link from elsewhere can't put words on it. */
export function noticePath(
  userId: string,
  text: string,
  link?: string,
  page: "/connectors" | "/home-box" = "/connectors",
) {
  const notice = seal(userId, PURPOSE, JSON.stringify({ text, link }));
  return `${page}?${new URLSearchParams({ notice })}`;
}

export function readNotice(
  userId: string,
  notice: unknown,
): Notice | undefined {
  if (typeof notice !== "string") return undefined;
  const text = open(userId, PURPOSE, notice);
  return text === undefined ? undefined : noticeSchema.parse(JSON.parse(text));
}
