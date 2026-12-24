import { open, seal } from "../server/sealed";

const LIFETIME_MS = 60 * 60 * 1000;

/**
 * The `state` to send along when a page sends the owner to another service.
 * Only this app can make one, so a link from anyone else can't pose as the
 * service sending the owner back. It holds for one step, for an hour.
 */
export function createState(userId: string, step: string): string {
  const sealed = seal(userId, step, String(Date.now() + LIFETIME_MS));
  return Buffer.from(sealed, "base64").toString("base64url");
}

export function isStateValid(
  userId: string,
  step: string,
  state: string | null,
): boolean {
  const sealed = Buffer.from(state ?? "", "base64url").toString("base64");
  return Number(open(userId, step, sealed)) > Date.now();
}
