/** A source check expires 24 hours after the copy was verified against GitHub. */
const CHECK_MS = 24 * 60 * 60_000;

export const isOverdue = (readAt: Date | null, now: number) =>
  readAt === null || now - readAt.getTime() >= CHECK_MS;
