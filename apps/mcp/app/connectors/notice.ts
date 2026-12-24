import { open, seal } from "../../sealed";

const PURPOSE = "notice";

/** The Connectors page with a message. Sealed, so a link from elsewhere can't put words on it. */
export function noticePath(userId: string, text: string): string {
  const notice = seal(userId, PURPOSE, text);
  return `/connectors?${new URLSearchParams({ notice })}`;
}

export function readNotice(userId: string, notice: unknown) {
  return typeof notice === "string" ? open(userId, PURPOSE, notice) : undefined;
}
