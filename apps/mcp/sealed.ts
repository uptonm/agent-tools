import * as internal from "@agent-tools/internal";
import { settings } from "./settings";

/** Text that passes through the browser or the CLI, which can't read, change or reuse it elsewhere. */

const labelOf = (userId: string, purpose: string) =>
  `${userId}/browser/${purpose}`;

export function seal(userId: string, purpose: string, text: string): string {
  const key = settings().KEY_ENCRYPTION_KEY;
  return internal.seal(key, labelOf(userId, purpose), text);
}

/** Undefined when it isn't something this app sealed for this user and purpose. */
export function open(
  userId: string,
  purpose: string,
  sealed: string,
): string | undefined {
  try {
    const key = settings().KEY_ENCRYPTION_KEY;
    return internal.unseal(key, labelOf(userId, purpose), sealed);
  } catch {
    return undefined;
  }
}
